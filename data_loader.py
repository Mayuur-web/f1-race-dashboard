import os
import fastf1


def load_race(year=2023, gp='Bahrain', session='R'):
    """Load and cache an F1 session via FastF1.

    Raises RuntimeError with a clear message if the session can't be loaded,
    instead of letting a raw FastF1/network exception kill the app at import time.
    """
    os.makedirs('cache', exist_ok=True)
    fastf1.Cache.enable_cache('cache')

    try:
        race = fastf1.get_session(year, gp, session)
        race.load()
        return race
    except Exception as e:
        raise RuntimeError(
            f"Failed to load session ({year} {gp} {session}): {e}"
        ) from e
