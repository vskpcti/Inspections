import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export async function GET() {
  try {
    // Query to get the latest inspection for each asset
    const query = `
      WITH latest_inspections AS (
        SELECT DISTINCT ON (asset_id) 
          id, asset_id, done_date, due_date, inspected_by, inspection_time
        FROM inspections
        ORDER BY asset_id, done_date DESC, id DESC
      )
      SELECT 
        a.id, 
        a.type, 
        a.category, 
        a.name, 
        a.controlling_station,
        TO_CHAR(li.done_date, 'YYYY-MM-DD') as last_inspection_date,
        TO_CHAR(li.due_date, 'YYYY-MM-DD') as due_date,
        li.inspected_by,
        li.inspection_time
      FROM assets a
      LEFT JOIN latest_inspections li ON a.id = li.asset_id
      ORDER BY 
        CASE a.type 
          WHEN 'STATION' THEN 1 
          WHEN 'CABIN' THEN 2 
          WHEN 'LC_GATE' THEN 3 
          ELSE 4 
        END,
        a.id;
    `;

    const result = await pool.query(query);
    const officersResult = await pool.query('SELECT designation, grade FROM officers ORDER BY designation;');
    const todayStr = new Date().toISOString().split('T')[0];

    const assets = result.rows.map(row => {
      let status = 'PENDING';
      if (row.due_date) {
        status = row.due_date >= todayStr ? 'DONE' : 'PENDING';
      }
      return {
        id: row.id,
        type: row.type,
        category: row.category,
        name: row.name,
        controlling_station: row.controlling_station,
        last_inspection_date: row.last_inspection_date || null,
        due_date: row.due_date || null,
        inspected_by: row.inspected_by || null,
        inspection_time: row.inspection_time || null,
        status: status
      };
    });

    // Compute summary
    const summary = {
      STATION: { total: 0, done: 0, pending: 0 },
      CABIN: { total: 0, done: 0, pending: 0 },
      LC_GATE: { total: 0, done: 0, pending: 0 },
      FOOTPLATE: { total: 0, done: 0, pending: 0 },
      CREW_LOBBY: { total: 0, done: 0, pending: 0 },
      RUNNING_ROOM: { total: 0, done: 0, pending: 0 },
      BRAKE_VAN: { total: 0, done: 0, pending: 0 }
    };

    assets.forEach(asset => {
      const type = asset.type as 'STATION' | 'CABIN' | 'LC_GATE' | 'FOOTPLATE' | 'CREW_LOBBY' | 'RUNNING_ROOM' | 'BRAKE_VAN';
      if (summary[type]) {
        summary[type].total++;
        if (asset.status === 'DONE') {
          summary[type].done++;
        } else {
          summary[type].pending++;
        }
      }
    });

    return NextResponse.json({
      summary: {
        stations: summary.STATION,
        cabins: summary.CABIN,
        gates: summary.LC_GATE,
        footplate: summary.FOOTPLATE,
        crew_lobby: summary.CREW_LOBBY,
        running_room: summary.RUNNING_ROOM,
        brake_van: summary.BRAKE_VAN
      },
      assets,
      officers: officersResult.rows
    });
  } catch (error) {
    console.error('Error fetching dashboard data:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
