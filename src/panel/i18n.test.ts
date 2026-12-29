import { assert, test } from 'orca/testing'
import { language, notice, preferredLanguage, setLanguage, t } from './i18n'
import { createLocalConfig } from './local-config'
import { SETTING_TITLES } from './display'

test('language preference falls back to Orca and never mutates a workspace or saved list', () => {
  assert.equal(preferredLanguage('zh-CN'), 'zh')
  assert.equal(preferredLanguage('zh-Hant'), 'zh')
  assert.equal(preferredLanguage('en-US'), 'en')
  assert.equal(preferredLanguage('fr-FR'), 'en')
  assert.equal(preferredLanguage(), 'zh')
  assert.equal(createLocalConfig().language, null)
  assert.equal(createLocalConfig({ 'language:v1': 'fr' }).language, null)
  assert.equal(createLocalConfig({ 'language:v1': 'en' }).language, 'en')
  assert.equal(createLocalConfig({ 'language:v1': 'zh' }).language, 'zh')
})

test('language changes translate UI labels without interpreting a user name as a message', () => {
  const prior = language()
  try {
    setLanguage('zh')
    const zh = Object.values(SETTING_TITLES).map((k) => t(k))
    assert.equal(t('Delete “{0}”?', 'Save'), '删除“Save”？')
    assert.equal(t('Display options'), '显示设置')
    setLanguage('en')
    assert.equal(t('收藏 {0}', '项目'), 'Favorite 项目')
    assert.equal(t('取消收藏 {0}', '{0} $&'), 'Remove {0} $& from favorites')
    assert.equal(t('constructor'), 'constructor')
    assert.equal(notice('项目 的实时状态不可用'), 'Live status unavailable for 项目')
    assert.ok(Object.values(SETTING_TITLES).every((k, i) => t(k) !== zh[i]))
  } finally {
    setLanguage(prior)
  }
})
