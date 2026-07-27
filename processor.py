def _pick_driver(laps, drv):
    # FastF1 renamed pick_driver -> pick_drivers in v3.x; support either.
    if hasattr(laps, 'pick_drivers'):
        return laps.pick_drivers(drv)
    return laps.pick_driver(drv)


def get_leaderboard(session):
    laps = session.laps
    drivers = laps['Driver'].unique()

    leaderboard = []

    for drv in drivers:
        drv_laps = _pick_driver(laps, drv)
        drv_laps = drv_laps.dropna(subset=['LapTime'])

        if drv_laps.empty:
            continue

        last_lap = drv_laps.iloc[-1]
        position = last_lap['Position']

        leaderboard.append({
            "driver": drv,
            "lap_time": str(last_lap['LapTime']),
            # Position can be NaN for in/out laps or incomplete data;
            # push those to the bottom instead of crashing on int(NaN).
            "position": int(position) if position == position else 999,
            "compound": last_lap['Compound']
        })

    return sorted(leaderboard, key=lambda x: x['position'])
