from processor import _pick_driver


def lap_time_trend(session, driver):
    laps = _pick_driver(session.laps, driver)
    laps = laps.dropna(subset=['LapTime'])

    return [
        {
            "lap": int(row['LapNumber']),
            "time": row['LapTime'].total_seconds()
        }
        for _, row in laps.iterrows()
    ]


def tire_strategy(session, driver):
    laps = _pick_driver(session.laps, driver)

    return [
        {
            "lap": int(row['LapNumber']),
            "compound": row['Compound']
        }
        for _, row in laps.iterrows()
    ]


def pace_analysis(session, driver):
    laps = _pick_driver(session.laps, driver)
    laps = laps.dropna(subset=['LapTime'])

    if laps.empty:
        return {"driver": driver, "average_pace": None}

    avg = laps['LapTime'].mean().total_seconds()

    return {
        "driver": driver,
        "average_pace": round(avg, 3)
    }


def next_pit_prediction(session, driver):
    """Rough placeholder heuristic (last lap + 10), not a real model.
    Flagged clearly to the caller so the UI can label it appropriately.
    """
    laps = _pick_driver(session.laps, driver)

    if laps.empty:
        return {"driver": driver, "predicted_pit_lap": None, "estimate": True}

    return {
        "driver": driver,
        "predicted_pit_lap": int(laps['LapNumber'].max() + 10),
        "estimate": True
    }


def fastest_driver(session):
    laps = session.laps.dropna(subset=['LapTime'])

    if laps.empty:
        return {"driver": None, "lap_time": None}

    fastest = laps.loc[laps['LapTime'].idxmin()]

    return {
        "driver": fastest['Driver'],
        "lap_time": fastest['LapTime'].total_seconds()
    }
