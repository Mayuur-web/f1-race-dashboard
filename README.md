# 🏁 F1 Race Analytics Dashboard

An interactive Formula 1 analytics dashboard built using FastF1, Flask, and JavaScript. Get real-time race analytics, lap time visualizations, tire strategies, and driver performance comparisons.

## ✨ Latest Updates
- ✅ Fixed critical bugs and improved error handling
- ✅ Optimized cache management (excluded pycache from tracking)
- ✅ Enhanced code stability and performance

## 🚀 Features
- **Live Leaderboard** - Real-time race standings and positions
- **Lap Time Visualization** - Interactive charts for lap performance analysis
- **Tire Strategy Tracking** - Monitor pit stops and tire compound strategies
- **Driver Pace Comparison** - Compare performance metrics across drivers
- **Pit Stop Prediction** - Analyze pit stop timing and strategy

## 🛠 Tech Stack
- **Backend:** Python (FastF1, Pandas, Flask)
- **Frontend:** JavaScript (Chart.js), HTML/CSS
- **Data Source:** FastF1 API (official F1 timing data)

## 📋 Prerequisites
- Python 3.8+
- pip or conda
- Modern web browser

## ▶️ Installation & Setup

### 1. Clone the Repository
```bash
git clone https://github.com/Mayuur-web/f1-race-dashboard.git
cd f1-race-dashboard
```

### 2. Install Dependencies
```bash
pip install -r requirements.txt
```

### 3. Start the Application
```bash
# Start the Flask backend
python backend/app.py

# Then open frontend/index.html in your browser
```

The dashboard will be available at `http://localhost:5000` (or your configured port)

## 📁 Project Structure
```
f1-race-dashboard/
├── backend/
│   ├── app.py                 # Flask server & main application
│   ├── fastf1_handler.py      # FastF1 API data fetching logic
│   ├── utils/                 # Utility functions
│   └── requirements.txt       # Python dependencies
├── frontend/
│   ├── index.html             # Main dashboard UI
│   ├── css/                   # Styling
│   ├── js/                    # Frontend logic & Chart.js
│   └── data/                  # Local cache (auto-managed)
└── README.md                  # Project documentation
```

## ⚙️ Configuration
- **FastF1 API:** Rate-limited by default. Adjust polling intervals in backend config if needed
- **Cache Management:** FastF1 automatically caches data in `frontend/data/`. This improves performance and reduces API calls
- **Race Selection:** Update race year/season settings in the dashboard UI to analyze different F1 seasons

## 🔒 Ignored Files
The following files are automatically excluded from version control for better repository hygiene:
- `__pycache__/` - Python cache files
- `*.pyc` - Compiled Python files
- `.cache/` - FastF1 cache (auto-managed by library)
- `node_modules/` - If using npm packages

## 🐛 Troubleshooting

### Port Already in Use
If port 5000 is already in use, update the port in `backend/app.py`:
```python
app.run(port=5001)  # Use a different port
```

### FastF1 API Errors
- Ensure you have an active internet connection
- Check if FastF1 servers are operational
- Try clearing the cache: delete the `frontend/data/` directory

### Chart Not Displaying
- Verify Chart.js is loaded correctly in your browser's developer console
- Check that JSON data is being returned from the backend

## 📊 Data Source
- **FastF1 API** - Official Formula 1 timing data and telemetry
- Real-time race updates during F1 events
- Historical data for past seasons and races

## 📈 Future Improvements
- 🔄 Real-time race updates with WebSocket support
- 🤖 Machine learning predictions for race outcomes
- 📡 Advanced telemetry overlays and driver telemetry data
- 📱 Mobile-responsive design improvements
- 🔐 User authentication and personalized dashboards
- 📧 Notifications for race events and alerts

## 🤝 Contributing
Contributions are welcome! Feel free to:
- Fork the repository
- Create a feature branch (`git checkout -b feature/amazing-feature`)
- Commit your changes (`git commit -m 'Add amazing feature'`)
- Push to the branch (`git push origin feature/amazing-feature`)
- Open a Pull Request

## 📄 License
This project is open source and available under the MIT License. See LICENSE file for details.

## 👤 Author
[Mayuur-web](https://github.com/Mayuur-web)

## 🙏 Acknowledgments
- [FastF1](https://theoehrly.github.io/FastF1/) - For providing excellent F1 data access
- [Flask](https://flask.palletsprojects.com/) - Web framework
- [Chart.js](https://www.chartjs.org/) - Data visualization library

---

**Questions or Issues?** Feel free to [open an issue](https://github.com/Mayuur-web/f1-race-dashboard/issues) on GitHub!
