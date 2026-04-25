import fastf1
import os

def load_race(year=2023, gp='Bahrain', session='R'):
    if not os.path.exists('cache'):
        os.makedirs('cache')

    fastf1.Cache.enable_cache('cache')
    race = fastf1.get_session(year, gp, session)
    race.load()
    return race