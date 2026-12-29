# Tracking Project Explorer upstream

Workspace Explorer is an independent derivative of [@sbalyakin's Project Explorer](https://github.com/sbalyakin/orca-project-explorer/tree/7c96a0a9798de3dbf12daa9e586d56e6d1beb954). Its integration base remains **v0.1.12** at `7c96a0a9798de3dbf12daa9e586d56e6d1beb954`. Workspace Explorer maintains its own version numbers.

## Maintenance check · 2026-12-27

GitHub's repository metadata showed an active, unarchived repository. The [tags](https://github.com/sbalyakin/orca-project-explorer/tags) and the commit history are the release evidence. GitHub's Releases endpoint returned an empty list.

| Upstream revision | UTC date | What changed |
| --- | --- | --- |
| [v0.1.13](https://github.com/sbalyakin/orca-project-explorer/compare/v0.1.12...v0.1.13) | 2026-12-25 | Workspace tab trees, file and terminal actions, drag and render changes, preference and CLI fixes |
| [v0.1.14](https://github.com/sbalyakin/orca-project-explorer/compare/v0.1.13...v0.1.14) | 2026-12-25 | Activity styling and revised screenshots |
| [v1.0.0](https://github.com/sbalyakin/orca-project-explorer/tree/3fb3f7c20dbe1909478c53ad20e7eb189899b3c4) | 2026-12-25 | Runtime client integration, host event refresh, file icon theme caching and rendering changes |
| [main at baa523e](https://github.com/sbalyakin/orca-project-explorer/commit/baa523e22a3ec490ab34246ea85932a0f5b91820) | 2026-12-26 | Copy a workspace path and reveal its folder |

The [pinned comparison](https://github.com/sbalyakin/orca-project-explorer/compare/7c96a0a9798de3dbf12daa9e586d56e6d1beb954...baa523e22a3ec490ab34246ea85932a0f5b91820) reports 92 commits and 145 changed files. The v1.0.0 manifest requires Orca ≥1.4.300. Its MIT license blob is identical to the one at v0.1.12.

Workspace Explorer addresses two problems highlighted by upstream's audit. A missing project no longer causes a refresh to discard saved preferences. The launcher uses `--flag=value` for user-entered text. These changes were implemented in this fork and tested separately. The upstream tab renderer, close actions, runtime client and post-tag folder actions have not been merged. The Workspace Explorer conversation pane, multi-host identity rules, shared favorites and navigation controls make a direct replacement unsafe.

## Repeat the comparison

Use a temporary checkout or the following read-only GitHub commands. Pin the reported head before reviewing the diff.

```sh
repo=sbalyakin/orca-project-explorer
base=7c96a0a9798de3dbf12daa9e586d56e6d1beb954
gh api "repos/$repo/tags" --jq '.[0:5][] | [.name,.commit.sha]'
head_sha=$(gh api "repos/$repo/commits/main" --jq .sha)
gh api "repos/$repo/compare/$base...$head_sha" --jq '{ahead_by,total_commits,files:(.files|length)}'
gh api "repos/$repo/contents/LICENSE?ref=$head_sha" --jq .sha
```

Review file and license changes before importing code. Compare session identities and permissions with [the local data contract](sessions.md). Record a new integration base only after a deliberate integration, rerun the tests and regenerate the sample images.
