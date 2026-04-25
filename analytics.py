def lap_time_trend(session, driver):
    laps = session.laps.pick_driver(driver)
    laps = laps.dropna(subset=['LapTime'])

    return [
        {
            "lap": int(row['LapNumber']),
            "time": row['LapTime'].total_seconds()
        }
        for _, row in laps.iterrows()
    ]


def tire_strategy(session, driver):
    laps = session.laps.pick_driver(driver)

    return [
        {
            "lap": int(row['LapNumber']),
            "compound": row['Compound']
        }
        for _, row in laps.iterrows()
    ]


def pace_analysis(session, driver):
    laps = session.laps.pick_driver(driver)
    laps = laps.dropna(subset=['LapTime'])

    avg = laps['LapTime'].mean().total_seconds()

    return {
        "driver": driver,
        "average_pace": round(avg, 3)
    }


def next_pit_prediction(session, driver):
    laps = session.laps.pick_driver(driver)

    return {
        "driver": driver,
        "predicted_pit_lap": int(laps['LapNumber'].max() + 10)
    }

def fastest_driver(session):
    laps = session.laps.dropna(subset=['LapTime'])

    fastest = laps.loc[laps['LapTime'].idxmin()]

    return {
        "driver": fastest['Driver'],
        "lap_time": fastest['LapTime'].total_seconds()
    }