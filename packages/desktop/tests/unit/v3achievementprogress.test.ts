import {test} from 'node:test'
import assert from 'node:assert/strict'
import {achievementGameProgress, gamerscoreCompletion} from '../../../desktop-v3/renderer/utils/achievementprogress'

test('only a known zero unlock count qualifies as no unlocks', () => {
    assert.equal(achievementGameProgress({earnedAchievements: 0, currentGamerscore: 0}), 'not-started')
    assert.equal(achievementGameProgress({currentGamerscore: 0, maxGamerscore: 100}), 'unknown')
    assert.equal(achievementGameProgress({earnedAchievements: 1, currentGamerscore: 0, maxGamerscore: 100}), 'started')
})

test('a known score proves progress and a known maximum proves Gamerscore completion', () => {
    assert.equal(achievementGameProgress({currentGamerscore: 20}), 'started')
    assert.equal(achievementGameProgress({currentGamerscore: 100, maxGamerscore: 100, earnedAchievements: 4}), 'complete')
    assert.equal(gamerscoreCompletion({currentGamerscore: 20, maxGamerscore: 100}), 0.2)
})
