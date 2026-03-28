import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminApi } from '@/services/adminApi';
import { AdminDashboardData, CollegeStat } from '@/types/dashboard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CollegeStatsChart } from '@/components/admin/CollegeStatsChart';
import { toast } from 'sonner';
import { BackButton } from '@/components/admin/BackButton';
import { Breadcrumb } from '@/components/admin/Breadcrumb';
import { PageHeader } from '@/components/admin/PageHeader';

export default function CollegeDashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const run = async () => {
      try {
        const dashboardData = await adminApi.getDashboardData('365d');
        setData(dashboardData);
      } catch (error: any) {
        console.error('Failed to fetch college stats:', error);
        const status = error?.status;
        if (status === 401 || status === 403) {
          toast.error('Please sign in as admin to view college insights');
          navigate('/admin');
        } else {
          toast.error('Failed to load college stats');
        }
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [navigate]);

  const collegeStats: CollegeStat[] = data?.collegeStats || [];

  return (
    <>
      <div className="space-y-4 mb-6">
        <BackButton fallbackPath="/admin" />
        <Breadcrumb items={[{ label: 'College Insights' }]} />
        <PageHeader
          title="College Insights"
          subtitle="Detailed performance analysis and reward tracking by college."
          actions={
            <Button 
              variant="outline" 
              onClick={() => navigate('/admin')}
              className="border-slate-200 shadow-sm"
            >
              Back to Dashboard
            </Button>
          }
        />
      </div>

      <div className="space-y-6">
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-1">
          <CollegeStatsChart data={collegeStats} loading={loading} />
        </div>

        <Card className="border-slate-100 shadow-sm rounded-xl overflow-hidden">
          <CardHeader className="bg-slate-50/50 border-b border-slate-100 py-4">
            <CardTitle className="text-xs font-bold text-slate-500 uppercase tracking-widest">Performance Breakdown</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {loading ? (
              <div className="p-20 flex flex-col items-center justify-center space-y-3">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-indigo-600 border-t-transparent"></div>
                <p className="text-sm font-medium text-slate-500">Processing insights...</p>
              </div>
            ) : !collegeStats.length ? (
              <div className="p-20 text-center italic text-slate-400">
                No college data available yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="bg-slate-50/30 text-left border-b border-slate-100">
                      <th className="py-4 px-6 font-bold text-slate-900 uppercase tracking-tighter text-[11px]">College / University Name</th>
                      <th className="py-4 px-4 font-bold text-slate-900 uppercase tracking-tighter text-[11px] text-center">Ambassadors</th>
                      <th className="py-4 px-4 font-bold text-slate-900 uppercase tracking-tighter text-[11px] text-center">Groups</th>
                      <th className="py-4 px-4 font-bold text-slate-900 uppercase tracking-tighter text-[11px] text-center">Members</th>
                      <th className="py-4 px-4 font-bold text-slate-900 uppercase tracking-tighter text-[11px] text-right">Paid Rewards</th>
                      <th className="py-4 px-6 font-bold text-slate-900 uppercase tracking-tighter text-[11px] text-right">Pending Rewards</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-50">
                    {collegeStats.map((c) => (
                      <tr key={c.college || 'Unknown'} className="hover:bg-slate-50/50 transition-colors">
                        <td className="py-4 px-6 font-semibold text-slate-900">{c.college || 'Unknown'}</td>
                        <td className="py-4 px-4 text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-600 border border-slate-200">
                            {c.ambassadors}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                            {c.groups}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-center">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-700">
                            {c.members}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-right font-mono text-slate-600 font-bold">
                          ₹{(c.rewardsPaid || 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-4 px-6 text-right font-mono text-indigo-600 font-bold">
                          ₹{(c.rewardsPending || 0).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

