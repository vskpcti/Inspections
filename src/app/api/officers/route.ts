import { NextResponse, NextRequest } from 'next/server';
import pool from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const yearStr = searchParams.get('year') || new Date().getFullYear().toString();
    const monthStr = searchParams.get('month') || (new Date().getMonth() + 1).toString();
    
    const year = parseInt(yearStr, 10);
    const month = parseInt(monthStr, 10);

    if (isNaN(year) || isNaN(month)) {
      return NextResponse.json(
        { error: 'Invalid year or month parameter' },
        { status: 400 }
      );
    }

    // 1. Get yearly half-yearly breakdown query
    const yearlyQuery = `
      SELECT 
        o.designation,
        o.grade,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) BETWEEN 1 AND 6 THEN 1 ELSE 0 END), 0)::int as jan_jun,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) BETWEEN 7 AND 12 THEN 1 ELSE 0 END), 0)::int as jul_dec,
        COUNT(i.id)::int as total
      FROM officers o
      LEFT JOIN inspections i ON o.designation = i.inspected_by AND EXTRACT(YEAR FROM i.done_date) = $1
      GROUP BY o.id, o.designation, o.grade
      ORDER BY 
        CASE o.grade 
          WHEN 'JA_GRADE' THEN 1 
          WHEN 'SR_SCALE' THEN 2 
          WHEN 'JR_SCALE' THEN 3 
          ELSE 4 
        END, 
        o.designation;
    `;
    const yearlyResult = await pool.query(yearlyQuery, [year]);

    // 2. Get monthly detailed quota query
    const monthlyQuery = `
      SELECT 
        o.designation,
        o.grade,
        COALESCE(SUM(CASE WHEN a.type IN ('STATION', 'CABIN') AND i.inspection_time = 'DAY' AND EXTRACT(MONTH FROM i.done_date) = $2 THEN 1 ELSE 0 END), 0)::int as station_day_done,
        COALESCE(SUM(CASE WHEN a.type IN ('STATION', 'CABIN') AND i.inspection_time = 'NIGHT' AND EXTRACT(MONTH FROM i.done_date) = $2 THEN 1 ELSE 0 END), 0)::int as station_night_done,
        COALESCE(SUM(CASE WHEN a.type = 'LC_GATE' AND EXTRACT(MONTH FROM i.done_date) = $2 THEN 1 ELSE 0 END), 0)::int as lc_gates_done,
        COALESCE(SUM(CASE WHEN a.type = 'FOOTPLATE' AND EXTRACT(MONTH FROM i.done_date) = $2 THEN 1 ELSE 0 END), 0)::int as footplate_done,
        COALESCE(SUM(CASE WHEN a.type = 'CREW_LOBBY' AND EXTRACT(MONTH FROM i.done_date) = $2 THEN 1 ELSE 0 END), 0)::int as crew_lobby_done,
        COALESCE(SUM(CASE WHEN a.type = 'RUNNING_ROOM' AND EXTRACT(MONTH FROM i.done_date) = $2 THEN 1 ELSE 0 END), 0)::int as running_room_done,
        COALESCE(SUM(CASE WHEN a.type = 'BRAKE_VAN' AND EXTRACT(MONTH FROM i.done_date) = $2 THEN 1 ELSE 0 END), 0)::int as brake_van_done,
        COALESCE(SUM(CASE WHEN a.type = 'CREW_LOBBY' AND EXTRACT(QUARTER FROM i.done_date) = EXTRACT(QUARTER FROM TO_DATE($1 || '-' || $2 || '-01', 'YYYY-MM-DD')) THEN 1 ELSE 0 END), 0)::int as crew_lobby_quarter_done,
        COALESCE(SUM(CASE WHEN a.type = 'RUNNING_ROOM' AND EXTRACT(QUARTER FROM i.done_date) = EXTRACT(QUARTER FROM TO_DATE($1 || '-' || $2 || '-01', 'YYYY-MM-DD')) THEN 1 ELSE 0 END), 0)::int as running_room_quarter_done
      FROM officers o
      LEFT JOIN inspections i ON o.designation = i.inspected_by AND EXTRACT(YEAR FROM i.done_date) = $1
      LEFT JOIN assets a ON i.asset_id = a.id
      GROUP BY o.id, o.designation, o.grade
      ORDER BY 
        CASE o.grade 
          WHEN 'JA_GRADE' THEN 1 
          WHEN 'SR_SCALE' THEN 2 
          WHEN 'JR_SCALE' THEN 3 
          ELSE 4 
        END, 
        o.designation;
    `;
    const monthlyResult = await pool.query(monthlyQuery, [year, month]);

    // 3. Process monthly results to attach quota info
    const monthlyData = monthlyResult.rows.map(row => {
      const grade = row.grade;
      
      // Quota targets based on grade
      let stationDayQuota = 4;
      let stationNightQuota = 1;
      let lcGatesQuota = 2;
      let footplateQuota = 2;
      let crewLobbyQuota = 1; // Quarterly
      let runningRoomQuota = 1; // Quarterly
      let brakeVanQuota = 1;

      if (grade === 'JA_GRADE' || grade === 'SR_SCALE') {
        stationDayQuota = 2;
        stationNightQuota = 1;
        lcGatesQuota = 1;
        footplateQuota = 1;
        crewLobbyQuota = 1; // Quarterly
        runningRoomQuota = 1; // Quarterly
        brakeVanQuota = 1;
      }

      const dayMet = row.station_day_done >= stationDayQuota;
      const nightMet = row.station_night_done >= stationNightQuota;
      const gatesMet = row.lc_gates_done >= lcGatesQuota;
      const footplateMet = row.footplate_done >= footplateQuota;
      const crewLobbyMet = row.crew_lobby_quarter_done >= crewLobbyQuota;
      const runningRoomMet = row.running_room_quarter_done >= runningRoomQuota;
      const brakeVanMet = row.brake_van_done >= brakeVanQuota;

      const quotaMet = dayMet && nightMet && gatesMet && footplateMet && crewLobbyMet && runningRoomMet && brakeVanMet;

      return {
        designation: row.designation,
        grade,
        station_day_done: row.station_day_done,
        station_day_quota: stationDayQuota,
        station_day_met: dayMet,
        station_night_done: row.station_night_done,
        station_night_quota: stationNightQuota,
        station_night_met: nightMet,
        lc_gates_done: row.lc_gates_done,
        lc_gates_quota: lcGatesQuota,
        lc_gates_met: gatesMet,
        footplate_done: row.footplate_done,
        footplate_quota: footplateQuota,
        footplate_met: footplateMet,
        crew_lobby_done: row.crew_lobby_done,
        crew_lobby_quarter_done: row.crew_lobby_quarter_done,
        crew_lobby_quota: crewLobbyQuota,
        crew_lobby_met: crewLobbyMet,
        running_room_done: row.running_room_done,
        running_room_quarter_done: row.running_room_quarter_done,
        running_room_quota: runningRoomQuota,
        running_room_met: runningRoomMet,
        brake_van_done: row.brake_van_done,
        brake_van_quota: brakeVanQuota,
        brake_van_met: brakeVanMet,
        quota_met: quotaMet
      };
    });

    // 4. Process yearly results to attach target info
    const yearlyData = yearlyResult.rows.map(row => {
      // Annual target is 80 for JA and Sr. Scale, 128 for Jr. Scale
      const minRequired = (row.grade === 'JA_GRADE' || row.grade === 'SR_SCALE') ? 80 : 128;
      return {
        designation: row.designation,
        grade: row.grade,
        jan_jun: row.jan_jun,
        jul_dec: row.jul_dec,
        total: row.total,
        min_required: minRequired
      };
    });

    // 5. Get Jan-Dec monthly breakdown count for each officer for the selected year
    const breakdownQuery = `
      SELECT 
        o.designation,
        o.grade,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 1 THEN 1 ELSE 0 END), 0)::int as jan,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 2 THEN 1 ELSE 0 END), 0)::int as feb,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 3 THEN 1 ELSE 0 END), 0)::int as mar,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 4 THEN 1 ELSE 0 END), 0)::int as apr,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 5 THEN 1 ELSE 0 END), 0)::int as may,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 6 THEN 1 ELSE 0 END), 0)::int as jun,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 7 THEN 1 ELSE 0 END), 0)::int as jul,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 8 THEN 1 ELSE 0 END), 0)::int as aug,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 9 THEN 1 ELSE 0 END), 0)::int as sep,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 10 THEN 1 ELSE 0 END), 0)::int as oct,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 11 THEN 1 ELSE 0 END), 0)::int as nov,
        COALESCE(SUM(CASE WHEN EXTRACT(MONTH FROM i.done_date) = 12 THEN 1 ELSE 0 END), 0)::int as "dec"
      FROM officers o
      LEFT JOIN inspections i ON o.designation = i.inspected_by AND EXTRACT(YEAR FROM i.done_date) = $1
      GROUP BY o.id, o.designation, o.grade
      ORDER BY 
        CASE o.grade 
          WHEN 'JA_GRADE' THEN 1 
          WHEN 'SR_SCALE' THEN 2 
          WHEN 'JR_SCALE' THEN 3 
          ELSE 4 
        END, 
        o.designation;
    `;
    const breakdownResult = await pool.query(breakdownQuery, [year]);

    // 6. Get detailed inspection counts for the selected year grouped by officer, month, asset type, and time
    const detailedQuery = `
      SELECT 
        i.inspected_by as designation,
        EXTRACT(MONTH FROM i.done_date)::int as month,
        a.type as asset_type,
        i.inspection_time,
        COUNT(i.id)::int as done_count
      FROM inspections i
      JOIN assets a ON i.asset_id = a.id
      WHERE EXTRACT(YEAR FROM i.done_date) = $1
      GROUP BY i.inspected_by, EXTRACT(MONTH FROM i.done_date), a.type, i.inspection_time;
    `;
    const detailedResult = await pool.query(detailedQuery, [year]);

    return NextResponse.json({
      year,
      month,
      yearly: yearlyData,
      monthly: monthlyData,
      breakdown: breakdownResult.rows,
      detailedBreakdown: detailedResult.rows
    });
  } catch (error) {
    console.error('Error fetching officers data:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
