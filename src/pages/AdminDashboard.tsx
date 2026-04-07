import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { MetricCard } from '@/components/admin/MetricCard';
import { StatCard } from '@/components/admin/StatCard';
import { RecentOrdersWidget } from '@/components/admin/RecentOrdersWidget';
import { adminApi } from '@/services/adminApi';
import { AdminDashboardData } from '@/types/dashboard';
import { LocalStorageService } from '@/lib/localStorage';
import {
  ShoppingCart,
  DollarSign,
  Users,
  TrendingUp,
  RefreshCw,
  Clock,
  ArrowRight,
  ShoppingBag,
  User as UserIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/admin/PageHeader';
import { toast } from 'sonner';

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [range, setRange] = useState<'7d' | '30d' | '120d' | '365d'>('7d');
  
  const loadStats = async () => {
    try {
      const token = LocalStorageService.loadAuthToken();
      const res = await fetch(`/api/admin/dashboard/stats?range=${range}`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });
      const statData = await res.json();
      setStats(statData);
    } catch (err) {
      console.error('Failed to fetch dashboard stats:', err);
    }
  };

  const fetchDashboardData = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      const [dashboardData] = await Promise.all([
        adminApi.getDashboardData(range),
        loadStats()
      ]);
      setData(dashboardData);

      if (isRefresh) {
        toast.success('Dashboard refreshed');
      }
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
      const status = (error as any)?.status;
      if (status === 401 || status === 403) {
        toast.error('Please sign in as admin to view the dashboard');
        navigate('/admin/order');
      } else {
        toast.error('Failed to load dashboard data');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range]);

  const handleRefresh = () => {
    fetchDashboardData(true);
  };

  return (
    <>
      <PageHeader
        title="Dashboard"
        subtitle="Welcome back! Here's your business overview."
        actions={
          <>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as any)}
              className="border border-slate-200 rounded-md px-3 py-1.5 text-sm bg-white shadow-sm focus:ring-2 focus:ring-brand-purple transition-all outline-none"
              aria-label="Select timeframe"
            >
              {/* <option value="24h">Last 24 hours</option> */}
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 1 month</option>
              <option value="120d">Last 4 months</option>
              <option value="365d">Last 1 year</option>
            </select>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={refreshing}
              className="gap-2 border-brand-purple/20 shadow-sm bg-white hover:bg-brand-light text-brand-purple font-semibold h-9"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button 
              onClick={() => navigate('/admin/order')} 
              size="sm"
              className="bg-gradient-to-br from-[#7C3AED] to-[#EC4899] text-white shadow-md hover:opacity-90 font-semibold h-9 px-4 transition-all"
            >
              View All Orders
            </Button>
          </>
        }
      />

      {/* Metric Cards Section (2 Rows - Option B Design) */}
      <div className="flex flex-col gap-5 mb-8">
        {/* Row 1 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <StatCard 
            title="Total Orders" 
            value={stats?.totalOrders} 
            trend={stats?.totalOrdersTrend} 
            trendLabel="vs prev range" 
            icon={ShoppingCart} 
            color="purple" 
            isLoading={loading} 
          />
          <StatCard 
            title="Total Revenue" 
            value={stats?.totalRevenue ? `₹${stats.totalRevenue.toLocaleString('en-IN')}` : undefined} 
            trend={stats?.totalRevenueTrend} 
            trendLabel="vs prev range" 
            icon={DollarSign} 
            color="pink" 
            isLoading={loading} 
          />
          <StatCard 
            title="Total Customers" 
            value={stats?.totalCustomers} 
            trend={stats?.totalCustomersTrend} 
            trendLabel="vs prev range" 
            icon={Users} 
            color="orange" 
            isLoading={loading} 
          />
          <StatCard 
            title="Avg Order Value" 
            value={stats?.avgOrderValue ? `₹${stats.avgOrderValue.toLocaleString('en-IN')}` : undefined} 
            trendLabel="Avg per order" 
            icon={TrendingUp} 
            color="deepPurple" 
            isLoading={loading} 
          />
        </div>

        {/* Row 2 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          <StatCard 
            title="Ambassador Groups" 
            value={stats?.ambassadorGroups} 
            trendLabel="Groups with ambassador" 
            icon={Users} 
            color="orange" 
            isLoading={loading} 
          />
          <StatCard 
            title="User Created Groups" 
            value={stats?.userCreatedGroups} 
            trendLabel="Direct groups" 
            icon={UserIcon} 
            color="purple" 
            isLoading={loading} 
          />
          <StatCard 
            title="Conversion Rate" 
            value={stats?.conversionRate !== undefined ? `${stats.conversionRate}%` : undefined} 
            trendLabel="Overall rate" 
            icon={Clock} 
            color="pink" 
            isLoading={loading} 
          />
        </div>
      </div>

      {/* Recent Orders - add clear top spacing */}
      <div className="mt-2 bg-white rounded-2xl shadow-sm border p-6">
        <RecentOrdersWidget orders={data?.recentOrders || []} loading={loading} />
      </div>
    </>
  );
}