const API = "http://127.0.0.1:5000";
let chart; // fix overlapping graphs

function loadLeaderboard() {
    fetch(`${API}/leaderboard`)
        .then(res => res.json())
        .then(data => {
            const table = document.querySelector('#leaderboard tbody');
            const dropdown = document.getElementById('driverSelect');

            table.innerHTML = "";
            dropdown.innerHTML = "";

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
        });
}

// 🔥 NEW: fastest driver insight
function loadInsights() {
    fetch(`${API}/fastest`)
        .then(res => res.json())
        .then(d => {
            document.getElementById('insights').innerHTML =
                `🔥 Fastest Lap: ${d.driver} (${d.lap_time}s)`;
        });
}

// 📊 FIXED chart (no overlap)
function loadChart(driver) {
    fetch(`${API}/lap_trend/${driver}`)
        .then(res => res.json())
        .then(data => {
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

// ⚡ Better analysis output
function compare() {
    const driver = document.getElementById('driverSelect').value;

    Promise.all([
        fetch(`${API}/pace/${driver}`).then(r => r.json()),
        fetch(`${API}/predict_pit/${driver}`).then(r => r.json())
    ]).then(([p, pit]) => {
        alert(
            `📊 ${driver}\n\nAvg Pace: ${p.average_pace}s\nPredicted Pit: Lap ${pit.predicted_pit_lap}`
        );
    });
}

document.getElementById('driverSelect').addEventListener('change', (e) => {
    loadChart(e.target.value);
});

// INIT
loadLeaderboard();
loadInsights();