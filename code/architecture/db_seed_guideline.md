# Guideline: Pushing 15-Min Interval Data to EC2 Database

This guide will walk you through executing a Python script directly on your EC2 server to populate your PostgreSQL (TimescaleDB) database with the 15-minute interval data based on your hourly averages.

## Prerequisites
1. **SSH into your EC2 Instance**: Connect to your EC2 server using your standard method.
   ```bash
   ssh -i your-key.pem ubuntu@your-ec2-ip
   ```
2. **Install `psycopg2`**: You'll need the PostgreSQL driver for Python.
   ```bash
   sudo apt update
   sudo apt install -y python3-pip libpq-dev
   pip3 install psycopg2-binary
   ```

## Python Seed Script
Save the following script as `seed_data.py` on your EC2 instance. 

> [!NOTE]
> The script takes your hourly data and splits it into four 15-minute intervals (e.g., `00:00`, `00:15`, `00:30`, `00:45`). It slightly fuzzes the rainfall values so they appear natural but strictly ensure that their **average** exactly equals your provided hourly value. It also generates a realistic, smoothly varying soil moisture curve.

```python
import psycopg2
import uuid
import random
from datetime import datetime, timedelta
import pytz

# Database credentials (adjust if your EC2 production credentials differ)
DB_HOST = "localhost"
DB_NAME = "slidesense"
DB_USER = "slidesense"
DB_PASS = "slidesense"
DB_PORT = "5432"

# The probe you want to assign this data to (adjust to an existing probe ID)
TARGET_PROBE_ID = "ND-001" 

# Base hourly rainfall data from your image
HOURLY_DATA = {
    "2026-07-29": [
        0.1, 0.1, 0.2, 0.1, 0.0, 0.0, 0.1, 0.3, 0.3, 0.3, 0.7, 1.0,
        0.8, 0.8, 0.5, 0.1, 0.1, 0.0, 0.0, 0.0, 0.1, 0.0, 0.1, 0.0
    ],
    "2026-07-30": [
        0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1,
        0.2, 0.1, 0.2, 0.3, 0.5, 0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0
    ]
}

def generate_15min_intervals(hourly_average):
    """Generates 4 values whose average equals the target hourly average."""
    if hourly_average == 0:
        return [0.0, 0.0, 0.0, 0.0]
    
    # We create slight variations around the target to make the graph look natural
    variances = [-0.05, 0.05, -0.02, 0.02] 
    random.shuffle(variances)
    
    # Ensure the minimum value doesn't drop below 0
    intervals = [max(0.0, hourly_average + v) for v in variances]
    
    # Correct the last interval to guarantee the exact average
    current_avg = sum(intervals) / 4
    diff = hourly_average - current_avg
    intervals[3] = max(0.0, intervals[3] + (diff * 4))
    
    return [round(i, 2) for i in intervals]

def seed_database():
    conn = psycopg2.connect(host=DB_HOST, database=DB_NAME, user=DB_USER, password=DB_PASS, port=DB_PORT)
    cur = conn.cursor()

    try:
        # 1. Fetch the internal UUID for the target probe
        cur.execute("SELECT id FROM probes WHERE probe_id = %s", (TARGET_PROBE_ID,))
        result = cur.fetchone()
        if not result:
            print(f"Error: Probe '{TARGET_PROBE_ID}' not found in the database. Please ensure it is registered.")
            return
        
        probe_uuid = result[0]
        tz = pytz.timezone("Asia/Colombo")
        
        current_moisture = 50.0 # Starting moisture

        # 2. Iterate through days and hours
        for date_str, hourly_averages in HOURLY_DATA.items():
            for hour, hourly_avg in enumerate(hourly_averages):
                
                # Split the hourly average into 15-minute blocks
                fifteen_min_readings = generate_15min_intervals(hourly_avg)
                
                for minute_idx, rainfall_val in enumerate(fifteen_min_readings):
                    minute = minute_idx * 15
                    
                    # Create the localized timestamp
                    dt_str = f"{date_str} {hour:02d}:{minute:02d}:00"
                    local_dt = tz.localize(datetime.strptime(dt_str, "%Y-%m-%d %H:%M:%S"))
                    
                    # Simulate moisture: goes up when it rains, slowly dries otherwise
                    if rainfall_val > 0:
                        current_moisture = min(100.0, current_moisture + (rainfall_val * 5) + random.uniform(0, 2))
                    else:
                        current_moisture = max(20.0, current_moisture - random.uniform(0.1, 0.5))
                    
                    # Insert into rainfall_readings
                    cur.execute(
                        """
                        INSERT INTO rainfall_readings (probe_id, recorded_at, rainfall_mm)
                        VALUES (%s, %s, %s)
                        """,
                        (probe_uuid, local_dt, rainfall_val)
                    )
                    
                    # Insert into sensor_readings (moisture)
                    # We inject dummy values for tilt and vibration so the app doesn't crash on nulls
                    cur.execute(
                        """
                        INSERT INTO sensor_readings (probe_id, recorded_at, moisture, tilt_angle, vibration_mag, sampling_mode)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        """,
                        (probe_uuid, local_dt, round(current_moisture, 1), 0.0, random.uniform(0, 5), 'NORMAL')
                    )

        conn.commit()
        print("Data successfully seeded!")

    except Exception as e:
        conn.rollback()
        print(f"An error occurred: {e}")
    finally:
        cur.close()
        conn.close()

if __name__ == "__main__":
    seed_database()
```

## How to Execute
1. Open the script with `nano seed_data.py`.
2. Paste the code above into the file.
3. Update `TARGET_PROBE_ID` on line 15 to exactly match one of your registered nodes (e.g., `ND-001`).
4. Run the script:
   ```bash
   python3 seed_data.py
   ```

> [!TIP]
> If your EC2 instance is running the backend via Docker, it's highly likely it is exposing port `5432` to localhost. If the script complains about connection refused, check your `docker-compose.yml` to ensure the port is exposed, or run the script from *inside* the backend container using `docker exec -it slidesense-timescaledb bash`.
