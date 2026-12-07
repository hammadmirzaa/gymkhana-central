import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load backend/.env (never committed). Real environment variables win over the file.
const envFile = resolve(process.cwd(), '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const need = (k: string, fallback?: string): string => {
  const v = process.env[k] ?? fallback;
  if (v === undefined || v === '') throw new Error(`Missing required setting ${k} (see .env.example)`);
  return v;
};

export const config = {
  port: Number(process.env.PORT ?? 5200),
  corsOrigins: (process.env.CORS_ORIGINS ?? 'http://localhost:3100').split(',').map((s) => s.trim()),
  db: {
    auth: (process.env.DB_AUTH ?? 'windows') as 'windows' | 'sql',
    server: need('DB_SERVER', 'localhost\\SQLEXPRESS'),
    user: process.env.DB_USER ?? '',
    password: process.env.DB_PASSWORD ?? '',
    names: {
      gymkhana: process.env.DB_GYMKHANA ?? 'gymkhana',
      hotel: process.env.DB_HOTEL ?? 'Hotel',
      store: process.env.DB_STORE ?? 'GeneralStore',
    },
    // separate accounting database that holds the chart of accounts (exists on the club server)
    compAccounts: process.env.DB_COMPACCOUNTS ?? 'CompAccounts',
  },
  /** Financial year used when listing GL accounts (the old API had '2026-2027' hard-coded). */
  glYear: process.env.GL_YEAR ?? '2026-2027',
  /** Folder holding uploaded files (Contact, Affiliation, ClubSOP, Logo, ...). */
  uploadDir: process.env.UPLOAD_DIR ?? '',
  /** Club details printed on letters (the non-secret part of the old appsettings "GymkhanaInformation"). */
  gym: {
    name: process.env.GYM_NAME ?? 'Gujranwala GYMKHANA',
    number: process.env.GYM_NUMBER ?? '+92 53 3607705',
    address: process.env.GYM_ADDRESS ?? 'Bhimber Road, Gujrat',
    officerName: process.env.GYM_OFFICER_NAME ?? 'SYED AZAZ ALI SHAH',
    designation: process.env.GYM_DESIGNATION ?? 'MANAGER',
    officerNumber: process.env.GYM_OFFICER_NUMBER ?? '+92 3001006965',
    /** Public address of this server, used in links that members open (letters). */
    publicUrl: (process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 5200}`).replace(/\/+$/, ''),
  },
  jwt: {
    secret: need('JWT_SECRET'),
    expiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  },
};
