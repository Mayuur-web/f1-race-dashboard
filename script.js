// Keep API path relative when served from Flask; otherwise use localhost dev server
const API = window.location.origin.includes('5000') ? '' : 'http://127.0.0.1:5000';

let chart;

function makeInitials(name){
    return name.split(' ').map(p=>p[0]).slice(0,2).join('').toUpperCase();
}

function formatTime(t){
    // keeps original string if non-number
    return (typeof t === 'number') ? t.toFixed(3) : t;
}

function loadLeaderboard(){
    fetch(`${API}/leaderboard`)
        .then(res=>res.json())
        .then(data=>{
            const table = document.querySelector('#leaderboard tbody');
            const dropdown = document.getElementById('driverSelect');

            table.innerHTML = '';
            dropdown.innerHTML = '';

            if(!data || data.length===0){
                table.innerHTML = `<tr><td colspan="4">No lap data available</td></tr>`;
                return;
            }

            data.forEach(d=>{
                const initials = makeInitials(d.driver || '---');
                const row = document.createElement('tr');

                row.innerHTML = `
                    <td>${d.position ?? '-'}</td>
                    <td class="driver-cell"><div class="avatar">${initials}</div><div><div style="font-weight:700">${d.driver}</div><div style="font-size:12px;color:var(--muted)">${d.team ?? ''}</div></div></td>
                    <td>${formatTime(d.lap_time)}</td>
                    <td>${d.compound ?? ''}</td>
                `;

                table.appendChild(row);

                const opt = document.createElement('option');
                opt.value = d.driver;
                opt.textContent = d.driver;
                dropdown.appendChild(opt);
            });

            // pick currently selected or first
            const selected = dropdown.value || dropdown.options[0].value;
            if(selected) loadChart(selected);
        })
        .catch(err=>{
            console.error('Failed loading leaderboard',err);
            document.querySelector('#leaderboard tbody').innerHTML = `<tr><td colspan="4">Failed to load leaderboard. Is the Flask server running?</td></tr>`;
        });
}

function loadInsights(){
    fetch(`${API}/fastest`)
        .then(res=>res.json())
        .then(d=>{
            const el = document.getElementById('insights');
            if(!d || !d.driver){ el.innerHTML=''; return; }
            el.innerHTML = `
                <div style="display:flex;justify-content:space-between;align-items:center">
                    <div>
                        <div style="font-size:12px;color:var(--muted)">Fastest Lap</div>
                        <div class="big">${d.driver} · ${d.lap_time.toFixed(3)}s</div>
                    </div>
                    <div style="text-align:right;color:var(--muted);font-size:13px">Updated: ${new Date().toLocaleTimeString()}</div>
                </div>
            `;
        })
        .catch(err=>{console.warn('insights load failed',err)});
}

function createGradient(ctx,area){
    const g = ctx.createLinearGradient(0,0,0,area.bottom);
    g.addColorStop(0,'rgba(0,255,209,0.16)');
    g.addColorStop(1,'rgba(255,59,59,0.04)');
    return g;
}

function loadChart(driver){
    if(!driver) return;
    fetch(`${API}/lap_trend/${encodeURIComponent(driver)}`)
        .then(res=>res.json())
        .then(data=>{
            if(!Array.isArray(data)) return;

            const laps = data.map(d=>d.lap);
            const times = data.map(d=>d.time);

            const ctx = document.getElementById('lapChart').getContext('2d');

            if(chart) chart.destroy();

            chart = new Chart(ctx,{
                type:'line',
                data:{
                    labels: laps,
                    datasets:[{
                        label:`${driver} Lap Times`,
                        data: times,
                        borderColor: 'rgba(0,255,209,0.95)',
                        backgroundColor: function(context){
                            const chartCtx = context.chart.ctx;
                            const area = context.chart.chartArea || {top:0,bottom:0};
                            return createGradient(chartCtx,area);
                        },
                        pointBackgroundColor: 'rgba(10,10,10,0.9)',
                        pointBorderColor: 'rgba(0,255,209,0.95)',
                        tension:0.22,
                        pointRadius:3,
                        borderWidth:2,
                        fill:true,
                    }]
                },
                options:{
                    responsive:true,
                    maintainAspectRatio:false,
                    plugins:{
                        legend:{display:false},
                        tooltip:{
                            backgroundColor:'#0b1220',
                            titleColor:'#fff',
                            bodyColor:'#d6f9f0',
                            borderWidth:0
                        }
                    },
                    scales:{
                        x:{
                            grid:{display:false,drawBorder:false},
                            ticks:{color:'var(--muted)'}
                        },
                        y:{
                            grid:{color:'rgba(255,255,255,0.02)'},
                            ticks:{color:'var(--muted)'}
                        }
                    }
                }
            });

            // update chart title
            const title = document.getElementById('chartTitle');
            if(title) title.textContent = `${driver} — Lap Time Trend`;
        })
        .catch(err=>{console.error('chart load failed',err)});
}

function compare(){
    const driver = document.getElementById('driverSelect').value;
    if(!driver) return;

    Promise.all([
        fetch(`${API}/pace/${encodeURIComponent(driver)}`).then(r=>r.json()),
        fetch(`${API}/predict_pit/${encodeURIComponent(driver)}`).then(r=>r.json())
    ]).then(([p,pit])=>{
        const pitLine = pit && pit.predicted_pit_lap
            ? `Estimated next pit: Lap ${pit.predicted_pit_lap} (heuristic)`
            : 'Not enough data to estimate a pit stop';

        const msg = `${driver}\n\nAvg Pace: ${p && p.average_pace ? p.average_pace + 's' : 'N/A'}\n${pitLine}`;
        // nicer modal could be added; keep simple for now
        alert(msg);
    }).catch(err=>{console.error('compare failed',err)});
}

// safe attach
document.addEventListener('DOMContentLoaded',()=>{
    const sel = document.getElementById('driverSelect');
    sel && sel.addEventListener('change',e=>loadChart(e.target.value));

    const refresh = document.getElementById('refreshBtn');
    refresh && refresh.addEventListener('click',()=>{ loadLeaderboard(); loadInsights(); });

    const viewAll = document.getElementById('viewAll');
    viewAll && viewAll.addEventListener('click',()=>{ document.getElementById('leaderboardCard').scrollIntoView({behavior:'smooth'}); });

    loadLeaderboard();
    loadInsights();
});
