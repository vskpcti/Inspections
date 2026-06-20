const fs = require('fs');
const path = require('path');
const { Client } = require('@neondatabase/serverless');

// Use env var or default from word doc
const connectionString = "postgresql://neondb_owner:npg_EseXDcfpg6P4@ep-sparkling-sunset-at8i36s2-pooler.c-9.us-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

// Standard officer mapping to align designations and grades
const OFFICERS_DATA = [
  { designation: 'Sr. DOM', grade: 'JA_GRADE' },
  { designation: 'Sr. DOM (M)', grade: 'JA_GRADE' },
  { designation: 'Sr. DOM (G)', grade: 'JA_GRADE' },
  { designation: 'DOM (M)', grade: 'SR_SCALE' },
  { designation: 'DOM (P)', grade: 'SR_SCALE' },
  { designation: 'DOM (C)', grade: 'SR_SCALE' },
  { designation: 'AOM', grade: 'JR_SCALE' },
  { designation: 'AOM (P)', grade: 'JR_SCALE' },
  { designation: 'AOM (M)', grade: 'JR_SCALE' },
  { designation: 'AOM (G)', grade: 'JR_SCALE' },
  { designation: 'AOM (C)', grade: 'JR_SCALE' },
  { designation: 'ARM/WMY', grade: 'JR_SCALE' },
  { designation: 'ARM/VSPS', grade: 'JR_SCALE' },
  { designation: 'SD/VSKP', grade: 'JR_SCALE' }
];

// Clean and map seed officer designation to standardized designation
function mapOfficerDesignation(name) {
  if (!name) return null;
  const clean = name.trim().replace(/\./g, '');
  if (clean === 'SD/VSKP') return 'SD/VSKP';
  if (clean === 'DOM/Chg' || clean === 'DOM/Chg.' || clean === 'DOM/C' || clean === 'DOM(C)') return 'DOM (C)';
  if (clean === 'DOM/P' || clean === 'DOM(P)') return 'DOM (P)';
  if (clean === 'DOM/M' || clean === 'DOM(M)') return 'DOM (M)';
  if (clean === 'ARM/VSPS') return 'ARM/VSPS';
  if (clean === 'ARM/WMY') return 'ARM/WMY';
  if (clean === 'AOM/C' || clean === 'AOM(C)' || clean === 'AOM©') return 'AOM (C)';
  if (clean === 'AOM/P' || clean === 'AOM(P)') return 'AOM (P)';
  if (clean === 'AOM/M' || clean === 'AOM(M)') return 'AOM (M)';
  if (clean === 'AOM/G' || clean === 'AOM(G)') return 'AOM (G)';
  if (clean === 'AOM') return 'AOM';
  if (clean === 'SrDOM' || clean === 'Sr DOM') return 'Sr. DOM';
  if (clean === 'SrDOM/M' || clean === 'Sr DOM/M' || clean === 'Sr DOM (M)') return 'Sr. DOM (M)';
  if (clean === 'SrDOM/G' || clean === 'Sr DOM/G' || clean === 'Sr DOM (G)') return 'Sr. DOM (G)';
  
  // Return the closest or standard default if not found
  return name;
}

// Calculate due date (+6 months)
function calculateDueDate(doneDateStr) {
  const date = new Date(doneDateStr);
  date.setMonth(date.getMonth() + 6);
  return date.toISOString().split('T')[0];
}

async function main() {
  console.log("Connecting to database...");
  const client = new Client({ connectionString });
  await client.connect();
  console.log("Connected successfully.");

  try {
    // 1. Drop existing tables
    console.log("Dropping existing tables if any...");
    await client.query("DROP TABLE IF EXISTS inspections CASCADE;");
    await client.query("DROP TABLE IF EXISTS assets CASCADE;");
    await client.query("DROP TABLE IF EXISTS officers CASCADE;");

    // 2. Create tables
    console.log("Creating tables...");
    await client.query(`
      CREATE TABLE officers (
        id SERIAL PRIMARY KEY,
        designation VARCHAR(50) UNIQUE NOT NULL,
        grade VARCHAR(20) NOT NULL CHECK (grade IN ('JA_GRADE', 'SR_SCALE', 'JR_SCALE')),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE assets (
        id SERIAL PRIMARY KEY,
        type VARCHAR(20) NOT NULL CHECK (type IN ('STATION', 'CABIN', 'LC_GATE')),
        category VARCHAR(50) NOT NULL,
        name VARCHAR(50) UNIQUE NOT NULL,
        controlling_station VARCHAR(50),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query(`
      CREATE TABLE inspections (
        id SERIAL PRIMARY KEY,
        asset_id INT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
        done_date DATE NOT NULL,
        due_date DATE NOT NULL,
        inspected_by VARCHAR(50) NOT NULL REFERENCES officers(designation) ON UPDATE CASCADE,
        inspection_time VARCHAR(10) DEFAULT 'DAY' CHECK (inspection_time IN ('DAY', 'NIGHT')),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
    `);

    await client.query("CREATE INDEX idx_inspections_asset ON inspections(asset_id);");
    await client.query("CREATE INDEX idx_inspections_officer ON inspections(inspected_by);");
    console.log("Tables created successfully.");

    // 3. Seed Officers
    console.log("Seeding officers...");
    for (const o of OFFICERS_DATA) {
      await client.query(
        "INSERT INTO officers (designation, grade) VALUES ($1, $2) ON CONFLICT DO NOTHING;",
        [o.designation, o.grade]
      );
    }
    console.log(`Seeded ${OFFICERS_DATA.length} officers.`);

    // 4. Load seed JSON file
    const seedFilePath = path.join("C:\\Users\\hp\\.gemini\\antigravity-ide\\brain\\b5dbd54d-64a2-40db-a5e2-cfff035d1a42\\scratch\\seed_arrays.json");
    if (!fs.existsSync(seedFilePath)) {
      throw new Error(`Seed arrays file not found at ${seedFilePath}`);
    }
    const seedData = JSON.parse(fs.readFileSync(seedFilePath, 'utf8'));

    // 5. Seed Assets
    console.log("Seeding assets...");
    const assetNameToId = {};
    for (const a of seedData.assets) {
      const res = await client.query(
        "INSERT INTO assets (name, type, category, controlling_station) VALUES ($1, $2, $3, $4) RETURNING id;",
        [a.name, a.type, a.category, a.controlling_station]
      );
      assetNameToId[a.name] = res.rows[0].id;
    }
    console.log(`Seeded ${seedData.assets.length} assets.`);

    // 6. Seed Inspections
    console.log("Seeding inspections...");
    let inspectionCount = 0;
    for (const insp of seedData.inspections) {
      const assetId = assetNameToId[insp.asset_name];
      if (!assetId) {
        console.warn(`Asset ID not found for name ${insp.asset_name}, skipping inspection.`);
        continue;
      }
      
      const stdOfficer = mapOfficerDesignation(insp.inspected_by);
      // Double check if officer exists in DB, if not add them dynamically
      const checkOfficer = await client.query("SELECT designation FROM officers WHERE designation = $1;", [stdOfficer]);
      if (checkOfficer.rowCount === 0) {
        console.log(`Dynamically adding missing officer designation: ${stdOfficer}`);
        // Default to JR_SCALE if not recognized
        await client.query("INSERT INTO officers (designation, grade) VALUES ($1, 'JR_SCALE');", [stdOfficer]);
      }
      
      const dueDate = calculateDueDate(insp.done_date);
      
      await client.query(
        "INSERT INTO inspections (asset_id, done_date, due_date, inspected_by, inspection_time) VALUES ($1, $2, $3, $4, 'DAY');",
        [assetId, insp.done_date, dueDate, stdOfficer]
      );
      inspectionCount++;
    }
    console.log(`Seeded ${inspectionCount} inspections.`);
    
    console.log("Seeding completed successfully!");
  } catch (error) {
    console.error("Error during seeding:", error);
  } finally {
    await client.end();
    console.log("Database connection closed.");
  }
}

main();
