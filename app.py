import os
from flask import Flask, jsonify
from flask_cors import CORS

from data_loader import load_race
from processor import get_leaderboard
from analytics import lap_time_trend, tire_strategy, pace_analysis, next_pit_prediction, fastest_driver

app = Flask(__name__)
CORS(app)

try:
    session = load_race()
except RuntimeError as e:
    # Fail loudly with a clear message rather than a raw traceback,
    # but still stop the app since nothing works without session data.
    raise SystemExit(f"[startup error] {e}")


def _known_driver(driver):
    return driver in session.laps['Driver'].unique()


@app.route('/leaderboard')
def leaderboard():
    return jsonify(get_leaderboard(session))


@app.route('/lap_trend/<driver>')
def lap_trend(driver):
    if not _known_driver(driver):
        return jsonify({"error": f"Unknown driver '{driver}'"}), 404
    return jsonify(lap_time_trend(session, driver))


@app.route('/tire_strategy/<driver>')
def tire(driver):
    if not _known_driver(driver):
        return jsonify({"error": f"Unknown driver '{driver}'"}), 404
    return jsonify(tire_strategy(session, driver))


@app.route('/pace/<driver>')
def pace(driver):
    if not _known_driver(driver):
        return jsonify({"error": f"Unknown driver '{driver}'"}), 404
    return jsonify(pace_analysis(session, driver))


@app.route('/predict_pit/<driver>')
def predict(driver):
    if not _known_driver(driver):
        return jsonify({"error": f"Unknown driver '{driver}'"}), 404
    return jsonify(next_pit_prediction(session, driver))


@app.route('/fastest')
def fastest():
    return jsonify(fastest_driver(session))


if __name__ == '__main__':
    # Debug mode only when explicitly enabled via env var - never by default.
    debug_mode = os.environ.get('FLASK_DEBUG', '0') == '1'
    app.run(debug=debug_mode)
