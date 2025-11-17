import { Switch, Route, Redirect, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";
import { ThemeProvider } from "@/lib/theme-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { NotificationBell } from "@/components/notification-bell";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogOut, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import NotFound from "@/pages/not-found";
import Login from "@/pages/login";
import ClientDashboard from "@/pages/client-dashboard";
import Analytics from "@/pages/analytics";
import PVSirAnalyticsPage from "@/pages/pv-sir-analytics";
import ManagerDashboard from "@/pages/manager-dashboard";
import VPDashboard from "@/pages/vp-dashboard";
import PVSirDashboard from "@/pages/pv-sir-dashboard";
import AccountsDashboard from "@/pages/accounts-dashboard";
import ITDashboard from "@/pages/it-dashboard";
import MaterialDashboard from "@/pages/material-dashboard";
import MaterialPending from "@/pages/material-pending";
import MaterialDeployed from "@/pages/material-deployed";
import AdminDashboard from "@/pages/admin-dashboard";
import SettingsPage from "@/pages/settings";
import ReleaseOrdersPage from "@/pages/release-orders";
import ReleaseOrderDetailPage from "@/pages/release-order-detail";
import AcceptedReleaseOrdersPage from "@/pages/accepted-release-orders";
import PaymentWorkOrderDetailPage from "@/pages/payment-work-order-detail";
import ClientBookings from "@/pages/client-bookings";
import WorkOrdersPage from "@/pages/work-orders";
import ClientPayments from "@/pages/client-payments";
import WorkOrderDetailPage from "@/pages/work-order-detail";
import RequestReviewPage from "@/pages/request-review";
import ClientManagementPage from "@/pages/client-management";
import ManagerWorkOrderNewPage from "@/pages/manager-work-order-new";
import LogsPage from "@/pages/logs";
import PVFinalApprovalsPage from "@/pages/pv-final-approvals";
import VPApprovalsPage from "@/pages/vp-approvals";
import VPPendingPage from "@/pages/vp-pending";
import PVPendingPage from "@/pages/pv-pending";
import ManagerSlotsPage from "@/pages/manager-slots";
import RevenuePage from "@/pages/revenue";
import VPReportsPage from "@/pages/vp-reports";
import AccountsPaymentsPage from "@/pages/accounts-payments";
import AccountsInvoicesPage from "@/pages/accounts-invoices";
import AccountsReportsPage from "@/pages/accounts-reports";
import ITSlotMasterPage from "@/pages/it-slot-master";
import ITDeploymentsPage from "@/pages/it-deployments";

function ProtectedRoute({ component: Component }: { component: () => JSX.Element }) {
  const { isAuthenticated } = useAuth();
  
  if (!isAuthenticated) {
    return <Redirect to="/login" />;
  }
  
  return <Component />;
}

function RoleBasedDashboard() {
  const { user } = useAuth();
  
  if (!user) {
    return <Redirect to="/login" />;
  }
  
  switch (user.role) {
    case "admin":
      return <AdminDashboard />;
    case "client":
      return <ClientDashboard />;
    case "manager":
      return <ManagerDashboard />;
    case "vp":
      return <VPDashboard />;
    case "pv_sir":
      return <PVSirDashboard />;
    case "accounts":
      return <AccountsDashboard />;
    case "it":
      return <ITDashboard />;
    case "material":
      return <MaterialDashboard />;
    default:
      return <ClientDashboard />;
  }
}

function RoleBasedAnalytics() {
  const { user } = useAuth();
  
  if (!user) {
    return <Redirect to="/login" />;
  }
  
  // PV Sir and Admin get the comprehensive analytics page
  if (user.role === "pv_sir" || user.role === "admin") {
    return <PVSirAnalyticsPage />;
  }
  
  // Others get the standard analytics page
  return <Analytics />;
}

function RoleBasedPayments() {
  const { user } = useAuth();
  
  if (!user) {
    return <Redirect to="/login" />;
  }
  
  // Accounts get the comprehensive payment tracking page
  if (user.role === "accounts" || user.role === "admin") {
    return <AccountsPaymentsPage />;
  }
  
  // Clients get the standard payments page
  return <ClientPayments />;
}

function RoleBasedApprovals() {
  const { user } = useAuth();
  
  if (!user) {
    return <Redirect to="/login" />;
  }
  
  // VP gets the VP approvals page (orders approved by VP)
  if (user.role === "vp") {
    return <VPApprovalsPage />;
  }
  
  // PV Sir gets the final approvals page
  if (user.role === "pv_sir") {
    return <PVFinalApprovalsPage />;
  }
  
  // Others redirect to dashboard
  return <Redirect to="/" />;
}

// Route helper: if client hits /bookings, show client bookings; others route to dashboard or their own list
function ClientNameResolver() {
  const { user } = useAuth();
  if (!user) return <Login />;
  if (user.role === 'client') return <ClientBookings />;
  // For managers/admins, reuse Work Orders page for /bookings or redirect to '/work-orders'
  if (user.role === 'manager') return <ReleaseOrdersPage />;
  return <RoleBasedDashboard />;
}

function Router() {
  const { isAuthenticated } = useAuth();
  
  return (
    <Switch>
      <Route path="/bookings">
        <ProtectedRoute component={ClientNameResolver} />
      </Route>
      <Route path="/login">
        {isAuthenticated ? <Redirect to="/" /> : <Login />}
      </Route>
      <Route path="/analytics">
        <ProtectedRoute component={RoleBasedAnalytics} />
      </Route>
      <Route path="/release-orders">
        <ProtectedRoute component={ReleaseOrdersPage} />
      </Route>
      <Route path="/release-orders/:id">
        <ProtectedRoute component={ReleaseOrderDetailPage} />
      </Route>
      <Route path="/accepted-release-orders">
        <ProtectedRoute component={AcceptedReleaseOrdersPage} />
      </Route>
      <Route path="/approvals">
        <ProtectedRoute component={RoleBasedApprovals} />
      </Route>
      <Route path="/pending">
        <ProtectedRoute component={VPPendingPage} />
      </Route>
      <Route path="/pv-pending">
        <ProtectedRoute component={PVPendingPage} />
      </Route>
      <Route path="/work-orders">
        <ProtectedRoute component={WorkOrdersPage} />
      </Route>
      <Route path="/clients">
        <ProtectedRoute component={ClientManagementPage} />
      </Route>
      <Route path="/manager/work-orders/new">
        <ProtectedRoute component={ManagerWorkOrderNewPage} />
      </Route>
      <Route path="/slots">
        <ProtectedRoute component={ManagerSlotsPage} />
      </Route>
      <Route path="/revenue">
        <ProtectedRoute component={RevenuePage} />
      </Route>
      <Route path="/reports">
        <ProtectedRoute component={VPReportsPage} />
      </Route>
      <Route path="/logs">
        <ProtectedRoute component={LogsPage} />
      </Route>
      <Route path="/request-review">
        <ProtectedRoute component={RequestReviewPage} />
      </Route>
      <Route path="/work-orders/:id">
        <ProtectedRoute component={WorkOrderDetailPage} />
      </Route>
      <Route path="/payments">
        <ProtectedRoute component={RoleBasedPayments} />
      </Route>
      <Route path="/payments/work-orders/:id">
        <ProtectedRoute component={PaymentWorkOrderDetailPage} />
      </Route>
      <Route path="/invoices">
        <ProtectedRoute component={AccountsInvoicesPage} />
      </Route>
      <Route path="/accounts-reports">
        <ProtectedRoute component={AccountsReportsPage} />
      </Route>
      <Route path="/settings">
        <ProtectedRoute component={SettingsPage} />
      </Route>
      <Route path="/slot-master">
        <ProtectedRoute component={ITSlotMasterPage} />
      </Route>
      <Route path="/deployments">
        <ProtectedRoute component={ITDeploymentsPage} />
      </Route>
      <Route path="/material-pending">
        <ProtectedRoute component={MaterialPending} />
      </Route>
      <Route path="/material-deployed">
        <ProtectedRoute component={MaterialDeployed} />
      </Route>
      <Route path="/">
        <ProtectedRoute component={RoleBasedDashboard} />
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function AppContent() {
  const { isAuthenticated, user, logout } = useAuth();
  const [location] = useLocation();
  const sidebarStyle = {
    "--sidebar-width": "16rem",
    "--sidebar-width-icon": "4rem",
  };
  
  // Get menu items for current user role
  const roleMenuItems = {
    client: [
      { title: "Dashboard", url: "/" },
      { title: "My Bookings", url: "/bookings" },
      { title: "Payments", url: "/payments" },
      { title: "Analytics", url: "/analytics" },
    ],
    manager: [
      { title: "Dashboard", url: "/" },
      { title: "Clients", url: "/clients" },
      { title: "Work Orders", url: "/work-orders" },
      { title: "Release Orders", url: "/release-orders" },
      { title: "Accepted R.O.", url: "/accepted-release-orders" },
      { title: "Slots", url: "/slots" },
      { title: "Revenue", url: "/revenue" },
      { title: "Logs", url: "/logs" },
    ],
    vp: [
      { title: "Dashboard", url: "/" },
      { title: "Approvals", url: "/approvals" },
      { title: "Pending", url: "/pending" },
      { title: "Accepted R.O.", url: "/accepted-release-orders" },
      { title: "Reports", url: "/reports" },
      { title: "Logs", url: "/logs" },
    ],
    pv_sir: [
      { title: "Dashboard", url: "/" },
      { title: "Final Approvals", url: "/approvals" },
      { title: "Pending", url: "/pv-pending" },
      { title: "Accepted R.O.", url: "/accepted-release-orders" },
      { title: "Analytics", url: "/analytics" },
    ],
    accounts: [
      { title: "Dashboard", url: "/" },
      { title: "Payments", url: "/payments" },
      { title: "Invoices", url: "/invoices" },
      { title: "Reports", url: "/accounts-reports" },
      { title: "Accepted R.O.", url: "/accepted-release-orders" },
    ],
    it: [
      { title: "Dashboard", url: "/" },
      { title: "Deployments", url: "/deployments" },
      { title: "Slot Master", url: "/slot-master" },
      { title: "Accepted R.O.", url: "/accepted-release-orders" },
    ],
    material: [
      { title: "Dashboard", url: "/" },
      { title: "Pending", url: "/material-pending" },
      { title: "Deployed", url: "/material-deployed" },
      { title: "Accepted R.O.", url: "/accepted-release-orders" },
    ],
    admin: [
      { title: "Admin Dashboard", url: "/" },
      { title: "User Management", url: "/users" },
      { title: "All Bookings", url: "/bookings" },
      { title: "System Settings", url: "/settings" },
      { title: "Analytics", url: "/analytics" },
      { title: "Accepted R.O.", url: "/accepted-release-orders" },
    ],
  };
  
  // Find current page title based on location
  const getCurrentPageTitle = () => {
    if (!user) return "";
    const menuItems = roleMenuItems[user.role as keyof typeof roleMenuItems] || roleMenuItems.client;
    
    // Check exact match first
    const exactMatch = menuItems.find(item => item.url === location);
    if (exactMatch) return exactMatch.title;
    
    // Check if location starts with any menu item URL (for detail pages)
    const pathMatch = menuItems.find(item => location.startsWith(item.url) && item.url !== "/");
    if (pathMatch) return pathMatch.title;
    
    // Default to Dashboard if on root
    if (location === "/") {
      return menuItems.find(item => item.url === "/")?.title || "Dashboard";
    }
    
    // For detail pages or other routes, try to extract from path
    const pathParts = location.split("/").filter(Boolean);
    if (pathParts.length > 0) {
      // Capitalize and format the path
      const pageName = pathParts[pathParts.length - 1]
        .split("-")
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
      return pageName;
    }
    
    return "";
  };
  
  const currentPageTitle = getCurrentPageTitle();
  
  if (!isAuthenticated) {
    return <Router />;
  }
  
  return (
    <SidebarProvider style={sidebarStyle as React.CSSProperties}>
      <div className="flex h-screen w-full">
        <AppSidebar />
        <div className="flex flex-col flex-1">
          <header className="flex items-center justify-between gap-4 px-6 py-4 border-b bg-background/95 backdrop-blur-sm shadow-sm">
            <div className="flex items-center gap-4">
              <SidebarTrigger data-testid="button-sidebar-toggle" className="hover:bg-muted/80 transition-colors" />
              <div>
                <h2 className="font-bold text-base" data-testid="text-page-title">
                  {currentPageTitle || user?.name}
                </h2>
                <p className="text-xs text-muted-foreground font-medium uppercase tracking-wide" data-testid="text-user-role">
                  {user?.role.replace("_", " ")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <NotificationBell />
              <ThemeToggle />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="flex items-center gap-2 h-auto px-2 py-1.5 hover:bg-muted/80">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center border border-primary/20">
                      <span className="text-primary font-bold text-xs">
                        {user?.name?.charAt(0).toUpperCase() || "U"}
                      </span>
                    </div>
                    <span className="font-medium text-sm">{user?.name}</span>
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <div className="flex flex-col space-y-1">
                      <p className="text-sm font-medium leading-none">{user?.name}</p>
                      <p className="text-xs leading-none text-muted-foreground">
                        {user?.email || user?.role.replace("_", " ").toUpperCase()}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={logout} className="cursor-pointer text-red-600 focus:text-red-600 focus:bg-red-50 dark:focus:bg-red-950">
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>Logout</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          <main className="flex-1 overflow-auto p-6 bg-gradient-to-b from-primary/5 to-background">
            <Router />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider defaultTheme="light">
        <TooltipProvider>
          <AuthProvider>
            <AppContent />
            <Toaster />
          </AuthProvider>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
