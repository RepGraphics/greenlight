type AchievementGame = {
    currentGamerscore?: number
    maxGamerscore?: number
    earnedAchievements?: number
}

export function gamerscoreCompletion({currentGamerscore, maxGamerscore}: AchievementGame) {
    return maxGamerscore && currentGamerscore !== undefined ? Math.min(1, currentGamerscore / maxGamerscore) : -1
}

export function achievementGameProgress(game: AchievementGame) {
    if (gamerscoreCompletion(game) === 1) return 'complete'
    if ((game.earnedAchievements ?? 0) > 0 || (game.currentGamerscore ?? 0) > 0) return 'started'
    if (game.earnedAchievements === 0) return 'not-started'
    return 'unknown'
}
