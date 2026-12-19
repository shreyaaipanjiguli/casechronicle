import { createCase } from "./caseService";
import { uploadEvidenceFiles } from "./evidenceService";

const DEMO_LOGIN_CSV = `event_id,timestamp,event_type,user_id,ip_address,device_id,transaction_id,summary
EVT001,2026-12-18T09:00:00+05:30,login,user_101,192.0.2.10,device_A,,Successful login from office network
EVT002,2026-12-18T09:15:00+05:30,file_access,user_101,192.0.2.10,device_A,,Accessed confidential document
EVT003,2026-12-18T09:30:00+05:30,login,user_202,198.51.100.20,device_B,,Successful login from external network
EVT004,2026-12-18T09:45:00+05:30,download,user_101,192.0.2.10,device_A,,Downloaded project archive
EVT005,2026-12-18T10:00:00+05:30,transaction,user_202,198.51.100.20,device_B,TXN5001,Transaction initiated
EVT006,2026-12-18T10:15:00+05:30,login,user_303,203.0.113.5,device_C,,Login from another network
EVT007,2026-12-18T10:30:00+05:30,file_access,user_101,192.0.2.10,device_A,,Accessed another project document
EVT008,2026-12-18T10:45:00+05:30,transaction,user_202,198.51.100.20,device_B,TXN5002,Second transaction initiated
EVT009,2026-12-18T11:00:00+05:30,logout,user_101,192.0.2.10,device_A,,User session ended
EVT010,2026-12-18T11:15:00+05:30,login,user_303,203.0.113.5,device_C,,Second login from same device`;

const DEMO_NETWORK_JSON = JSON.stringify(
  [
    {
      event_id: "NET001",
      timestamp: "2026-12-18T09:05:00+05:30",
      event_type: "network_connection",
      user_id: "user_101",
      ip_address: "192.0.2.10",
      device_id: "device_A",
      target: "internal-server",
      summary: "Connection to internal server",
    },
    {
      event_id: "NET002",
      timestamp: "2026-12-18T09:35:00+05:30",
      event_type: "network_connection",
      user_id: "user_202",
      ip_address: "198.51.100.20",
      device_id: "device_B",
      target: "external-server",
      summary: "Connection to external server",
    },
    {
      event_id: "NET003",
      timestamp: "2026-12-18T10:20:00+05:30",
      event_type: "network_connection",
      user_id: "user_303",
      ip_address: "203.0.113.5",
      device_id: "device_C",
      target: "mail-server",
      summary: "Connection to mail server",
    },
    {
      event_id: "NET004",
      timestamp: "2026-12-18T10:45:00+05:30",
      event_type: "network_connection",
      user_id: "user_202",
      ip_address: "198.51.100.20",
      device_id: "device_B",
      target: "payment-server",
      summary: "Connection to payment server",
    },
    {
      event_id: "NET005",
      timestamp: "2026-12-18T11:20:00+05:30",
      event_type: "network_connection",
      user_id: "user_303",
      ip_address: "203.0.113.5",
      device_id: "device_C",
      target: "mail-server",
      summary: "Repeated connection to mail server",
    },
  ],
  null,
  2
);

const DEMO_QUALITY_CSV = `event_id,timestamp,event_type,user_id,ip_address,device_id,summary
Q001,2026-12-18T12:00:00+05:30,login,user_404,192.0.2.40,device_D,Valid record
Q002,,file_access,user_404,192.0.2.40,device_D,Missing timestamp
Q003,not-a-date,login,user_505,198.51.100.50,device_E,Invalid timestamp
Q004,2026-12-18T12:30:00+05:30,download,user_404,192.0.2.40,device_D,Another valid record
Q005,2026-12-18T12:30:00+05:30,download,user_404,192.0.2.40,device_D,Duplicate event candidate`;

/**
 * Creates a real investigation in the backend and uploads the 3 sample demo files
 * through the genuine upload + SHA-256 preservation endpoints.
 */
export async function launchDemoInvestigation(): Promise<string> {
  const created = await createCase({
    title: "Sample Activity Investigation (Demo)",
    description:
      "Explore how login records, network logs, and records with date issues come together into one clear timeline.",
    default_timezone: "Asia/Kolkata",
  });

  const files = [
    new File([DEMO_LOGIN_CSV], "login_activity.csv", { type: "text/csv" }),
    new File([DEMO_NETWORK_JSON], "network_activity.json", {
      type: "application/json",
    }),
    new File([DEMO_QUALITY_CSV], "quality_test.csv", { type: "text/csv" }),
  ];

  await uploadEvidenceFiles(created.id, files);
  return created.id;
}
