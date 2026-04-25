def get_leaderboard(session):
    laps = session.laps
    drivers = laps['Driver'].unique()

    leaderboard = []

    for drv in drivers:
        drv_laps = laps.pick_driver(drv)
        drv_laps = drv_laps.dropna(subset=['LapTime'])

        if drv_laps.empty:
            continue

        last_lap = drv_laps.iloc[-1]

        leaderboard.append({
            "driver": drv,
            "lap_time": str(last_lap['LapTime']),
            "position": int(last_lap['Position']),
            "compound": last_lap['Compound']
        })

    return sorted(leaderboard, key=lambda x: x['position'])