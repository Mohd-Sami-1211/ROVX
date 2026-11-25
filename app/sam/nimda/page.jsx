import AdminDashboard from "../../../components/admin-dashboard";
import "./dashboard.css";

export const metadata = {
  title: "ROVX Organizer Dashboard",
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminDashboard />;
}
