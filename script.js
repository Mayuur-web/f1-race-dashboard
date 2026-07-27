// Relative URL so this works wherever the Flask app is deployed,
// not just on localhost:5000.
const API = window.location.origin.includes('5000')
    ? ''
    : 'http://127.0.0.1:5000';

let chart;

function loadLeaderboard() {
    fetch(`${API}/leaderboard`)
        .then(res => res.json())
        .then(data => {
            const table = document.querySelector('#leaderboard tbody');
            const dropdown = document.getElementById('driverSelect');

            table.innerHTML = "";
            dropdown.innerHTML = "";

            if (!data || data.length === 0) {
                table.innerHTML = `<tr><td colspan="4">No lap data available</td></tr>`;
                return;
            }

            data.forEach(d => {
                table.innerHTML += `
                    <tr>
                        <td>${d.position}</td>
                        <td>${d.driver}</td>
                        <td>${d.lap_time}</td>
                        <td>${d.compound}</td>
                    </tr>
                `;
                dropdown.innerHTML += `<option value="${d.driver}">${d.driver}</option>`;
            });

            loadChart(data[0].driver);
        })
        .catch(() => {
            document.querySelector('#leaderboard tbody').innerHTML =
                `<tr><td colspan="4">Failed to load leaderboard. Is the Flask server running?</td></tr>`;
        });
}

function loadInsights() {
    fetch(`${API}/fastest`)
        .then(res => res.json())
        .then(d => {
            if (!d.driver) {
                document.getElementById('insights').innerHTML = '';
                return;
            }
            document.getElementById('insights').innerHTML =
                `🔥 Fastest Lap: ${d.driver} (${d.lap_time.toFixed(3)}s)`;
        })
        .catch(() => {});
}

function loadChart(driver) {
    fetch(`${API}/lap_trend/${driver}`)
        .then(res => res.json())
        .then(data => {
            if (!Array.isArray(data)) return;

            const laps = data.map(d => d.lap);
            const times = data.map(d => d.time);

            if (chart) chart.destroy();

            chart = new Chart(document.getElementById('lapChart'), {
                type: 'line',
                data: {
                    labels: laps,
                    datasets: [{
                        label: `${driver} Lap Times`,
                        data: times,
                        borderWidth: 2
                    }]
                }
            });
        });
}

function compare() {
    const driver = document.getElementById('driverSelect').value;
    if (!driver) return;

    Promise.all([
        fetch(`${API}/pace/${driver}`).then(r => r.json()),
        fetch(`${API}/predict_pit/${driver}`).then(r => r.json())
    ]).then(([p, pit]) => {
        const pitLine = pit.predicted_pit_lap
            ? `Estimated next pit: Lap ${pit.predicted_pit_lap} (rough heuristic, not a model)`
            : 'Not enough data to estimate a pit stop';
        alert(`📊 ${driver}\n\nAvg Pace: ${p.average_pace ?? 'N/A'}s\n${pitLine}`);
    });
}

document.getElementById('driverSelect').addEventListener('change', (e) => {
    loadChart(e.target.value);
});

loadLeaderboard();
loadInsights();
