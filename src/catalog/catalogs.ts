// Model lists cached in the plugin's storage: shown at once, refreshed in the background when old.
import type { OrcaWorkerApi } from 'orca/worker'
import '../protocol'
import type { ModelCatalog } from '../types'
import { probeModels } from './probe'

const MAX_AGE_MS = 6 * 60 * 60 * 1000
const storageKey = (agent: string): string => `models-v3:${agent}`

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isCatalog(value: unknown): value is ModelCatalog {
  return typeof value === 'object' && value !== null && Array.isArray((value as ModelCatalog).models)
}

export function createCatalogs(orca: OrcaWorkerApi, now: () => number = Date.now, probe: typeof probeModels = probeModels) {
  const inFlight = new Map<string, Promise<ModelCatalog>>()

  // Windows and WSL may offer different providers. Keep scoped catalogs out
  // of the shared storage and background broadcasts, and bound their lifetime.
  const scoped = new Map<string, ModelCatalog>()
  function workspaceModels(agent: string, workspaceId: string, refresh: boolean) {
    const key = JSON.stringify([workspaceId, agent])
    const running = inFlight.get(key)
    if (running) return running
    const prior = scoped.get(key)
    if (!refresh && prior && now() - prior.fetchedAt < MAX_AGE_MS) return prior
    const result = probe(agent, workspaceId).then(models => {
      const catalog = { agent, models, fetchedAt: now(), supported: models.length > 0 }
      if (models.length) {
        if (scoped.size >= 32) scoped.delete(scoped.keys().next().value!)
        scoped.set(key, catalog)
      }
      return catalog
    }).finally(() => inFlight.delete(key))
    inFlight.set(key, result)
    return result
  }

  async function cached(agent: string): Promise<ModelCatalog | null> {
    const value = await orca.storage.get(storageKey(agent))
    return isCatalog(value) ? value : null
  }

  /** One listing per agent at a time; a failure keeps the earlier models and says why it failed. */
  function refresh(agent: string): Promise<ModelCatalog> {
    const running = inFlight.get(agent)
    if (running) return running
    const run = (async (): Promise<ModelCatalog> => {
      try {
        const models = await probe(agent)
        if (models.length === 0) {
          const earlier = await cached(agent)
          if (earlier && earlier.models.length > 0) return earlier
          return { agent, models: [], fetchedAt: 0, supported: false }
        }
        const catalog: ModelCatalog = { agent, models, fetchedAt: now(), supported: true }
        await orca.storage.set(storageKey(agent), catalog)
        return catalog
      } catch (error: unknown) {
        const earlier = await cached(agent)
        return { agent, models: earlier?.models ?? [], fetchedAt: earlier?.fetchedAt ?? 0, supported: true, error: errorText(error) }
      } finally {
        inFlight.delete(agent)
      }
    })()
    inFlight.set(agent, run)
    return run
  }

  return {
    async get(agent: string, forceRefresh = false, workspaceId?: string): Promise<ModelCatalog> {
      if (workspaceId) return workspaceModels(agent, workspaceId, forceRefresh)
      const earlier = await cached(agent)
      if (earlier && !forceRefresh) {
        if (now() - earlier.fetchedAt > MAX_AGE_MS) {
          // Orca stops the worker on an unhandled rejection; storage can fail while Orca quits.
          void refresh(agent).then((catalog) => orca.panels.post('models.updated', catalog)).catch(() => undefined)
        }
        return earlier
      }
      return refresh(agent)
    }
  }
}
