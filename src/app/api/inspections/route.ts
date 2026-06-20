import { NextResponse } from 'next/server';
import pool from '@/lib/db';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { asset_id, done_date, inspected_by, inspection_time, due_date } = body;

    // Validate inputs
    if (!asset_id || !done_date || !inspected_by) {
      return NextResponse.json(
        { error: 'asset_id, done_date, and inspected_by are required fields.' },
        { status: 400 }
      );
    }

    // Validate inspection time
    const time = inspection_time === 'NIGHT' ? 'NIGHT' : 'DAY';

    // Verify asset exists
    const assetCheck = await pool.query('SELECT id, type FROM assets WHERE id = $1;', [asset_id]);
    if (assetCheck.rowCount === 0) {
      return NextResponse.json(
        { error: 'Asset not found.' },
        { status: 404 }
      );
    }

    // Verify officer exists
    const officerCheck = await pool.query('SELECT designation FROM officers WHERE designation = $1;', [inspected_by]);
    if (officerCheck.rowCount === 0) {
      return NextResponse.json(
        { error: 'Officer designation not found.' },
        { status: 404 }
      );
    }

    // Calculate due date if not provided
    let calculatedDueDate = due_date;
    if (!calculatedDueDate) {
      const date = new Date(done_date);
      date.setMonth(date.getMonth() + 6);
      calculatedDueDate = date.toISOString().split('T')[0];
    }

    // Insert inspection record
    const insertQuery = `
      INSERT INTO inspections (asset_id, done_date, due_date, inspected_by, inspection_time)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING id, asset_id, done_date, due_date, inspected_by, inspection_time;
    `;
    const result = await pool.query(insertQuery, [
      asset_id,
      done_date,
      calculatedDueDate,
      inspected_by,
      time
    ]);

    return NextResponse.json({
      success: true,
      message: 'Inspection logged successfully.',
      inspection: result.rows[0]
    });
  } catch (error) {
    console.error('Error logging inspection:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
