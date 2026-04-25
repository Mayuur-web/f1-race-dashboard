from flask import Flask, jsonify
from flask_cors import CORS
from data_loader import load_race
from processor import get_leaderboard
from analytics import lap_time_trend, tire_strategy, pace_analysis, next_pit_prediction
from analytics import fastest_driver 

app = Flask(__name__)
CORS(app)

session = load_race()

@app.route('/leaderboard')
def leaderboard():
    return jsonify(get_leaderboard(session))


@app.route('/lap_trend/<driver>')
def lap_trend(driver):
    return jsonify(lap_time_trend(session, driver))


@app.route('/tire_strategy/<driver>')
def tire(driver):
    return jsonify(tire_strategy(session, driver))


@app.route('/pace/<driver>')
def pace(driver):
    return jsonify(pace_analysis(session, driver))


@app.route('/predict_pit/<driver>')
def predict(driver):
    return jsonify(next_pit_prediction(session, driver))

@app.route('/fastest')
def fastest():
    return jsonify(fastest_driver(session))


if __name__ == '__main__':
    app.run(debug=True)