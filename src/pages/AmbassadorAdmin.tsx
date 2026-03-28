import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Link } from 'react-router-dom';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Pagination } from '@/components/admin/Pagination';
import { ambassadorAdminApi, WaitlistItem } from '@/services/ambassadorAdminApi';
import { getAmbassadorRewards as getAmbassadorRewardsApi, Paginated, AmbassadorRewardItem } from '@/lib/ambassadorApi';
import { Search, CheckCircle, Clock, UserPlus, XCircle, ChevronRight, Mail, Phone, MapPin, GraduationCap, DollarSign, Users, Award, Wallet, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/admin/PageHeader';
import { BackButton } from '@/components/admin/BackButton';
import { Breadcrumb } from '@/components/admin/Breadcrumb';
import { MetricCard } from '@/components/admin/MetricCard';
import { StatCard } from '@/components/admin/StatCard';
import { cn } from '@/lib/utils';

export default function AmbassadorAdmin() {
  const [searchTerm, setSearchTerm] = useState('');
  const [ambassadors, setAmbassadors] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      city?: string;
      phone: string;
      college?: string;
      referralCode: string;
      referralLink: string;
      upiId?: string;
      totals: {
        rewardsPaid: number;
        rewardsPending: number;
      };
      totalGroups?: number;
      createdAt: string;
    }>
  >([]);
  const [ambassadorsTotal, setAmbassadorsTotal] = useState(0);
  const [allRewards, setAllRewards] = useState<AmbassadorRewardItem[]>([]);
  const [waitlistEntries, setWaitlistEntries] = useState<WaitlistItem[]>([]);
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [approvingWaitlistId, setApprovingWaitlistId] = useState<string | null>(null);
  const [rejectingWaitlistId, setRejectingWaitlistId] = useState<string | null>(null);
  const [showWaitlist, setShowWaitlist] = useState(true);
  const [ambassadorPage, setAmbassadorPage] = useState(1);
  const [ambassadorPageSize, setAmbassadorPageSize] = useState(20);
  const [waitlistPage, setWaitlistPage] = useState(1);
  const [waitlistTotal, setWaitlistTotal] = useState(0);
  const [waitlistPageSize, setWaitlistPageSize] = useState(10);

  const loadAmbassadors = async () => {
    try {
      const res = await ambassadorAdminApi.listAmbassadors(
        ambassadorPage,
        ambassadorPageSize,
        searchTerm.trim()
      );
      setAmbassadors(res.items || []);
      setAmbassadorsTotal(res.total || res.items?.length || 0);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load ambassadors');
    }
  };

  const loadAdminRewards = async () => {
    try {
      // Load all rewards for stats
      const allRes = await ambassadorAdminApi.getRewards(1, 1000);
      setAllRewards(allRes.items || []);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load rewards stats');
    }
  };

  useEffect(() => {
    setAmbassadorPage(1);
  }, [searchTerm]);

  useEffect(() => {
    loadAmbassadors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, ambassadorPage, ambassadorPageSize]);

  useEffect(() => {
    loadAdminRewards();
  }, []);

  useEffect(() => {
    loadWaitlist();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waitlistPage, waitlistPageSize]);

  const loadWaitlist = async () => {
    try {
      setWaitlistLoading(true);
      const res = await ambassadorAdminApi.listWaitlist(
        waitlistPage,
        waitlistPageSize,
        'pending'
      );
      setWaitlistEntries(res.items || []);
      setWaitlistTotal(res.total ?? res.items?.length ?? 0);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load waitlist');
    } finally {
      setWaitlistLoading(false);
    }
  };

  const handleApproveWaitlist = async (id: string) => {
    try {
      setApprovingWaitlistId(id);
      await ambassadorAdminApi.approveWaitlist(id);
      toast.success('Ambassador approved and created successfully');
      await loadWaitlist();
      await loadAmbassadors(); // Refresh ambassadors list
    } catch (e: any) {
      toast.error(e?.message || 'Failed to approve waitlist entry');
    } finally {
      setApprovingWaitlistId(null);
    }
  };

  const handleRejectWaitlist = async (id: string) => {
    if (!confirm('Are you sure you want to reject this application?')) {
      return;
    }
    try {
      setRejectingWaitlistId(id);
      await ambassadorAdminApi.rejectWaitlist(id);
      toast.success('Application rejected');
      await loadWaitlist();
    } catch (e: any) {
      toast.error(e?.message || 'Failed to reject waitlist entry');
    } finally {
      setRejectingWaitlistId(null);
    }
  };

  // Calculate real stats from fetched data
  const stats = {
    totalAmbassadors: ambassadorsTotal,
    totalRewards: allRewards.reduce((sum, r) => sum + (r.rewardAmount || 0), 0),
    pendingPayouts: allRewards
      .filter(r => r.status === 'pending' || r.status === 'Pending')
      .reduce((sum, r) => sum + (r.rewardAmount || 0), 0),
    paidPayouts: allRewards
      .filter(r => r.status === 'Paid' || r.status === 'paid')
      .reduce((sum, r) => sum + (r.rewardAmount || 0), 0),
  };

  return (
    <>
      <div className="space-y-4 mb-6">
        <BackButton fallbackPath="/admin" />
        <Breadcrumb items={[{ label: 'Ambassadors' }]} />
        <PageHeader
          title="Campus Ambassador Admin"
          subtitle="Manage campus partners, verify applications, and process payout rewards."
          actions={
            <Button
              variant="outline"
              size="sm"
              className="gap-2 border-brand-purple/20 shadow-sm bg-white hover:bg-brand-light text-brand-purple font-semibold h-9"
              onClick={() => {
                loadAmbassadors();
                loadAdminRewards();
                loadWaitlist();
              }}
            >
              <RefreshCw className="h-4 w-4" />
              Sync Data
            </Button>
          }
        />
      </div>

      <div className="space-y-8">
        {/* Stats Cards (Option B Design) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <StatCard
            title="Total Ambassadors"
            value={stats.totalAmbassadors}
            icon={Users}
            color="purple"
          />
          <StatCard
            title="Total Earnings"
            value={`₹${stats.totalRewards.toLocaleString('en-IN')}`}
            icon={Award}
            color="pink"
          />
          <StatCard
            title="Pending Payouts"
            value={`₹${stats.pendingPayouts.toLocaleString('en-IN')}`}
            icon={Clock}
            color="orange"
          />
          <StatCard
            title="Total Paid"
            value={`₹${stats.paidPayouts.toLocaleString('en-IN')}`}
            icon={Wallet}
            color="deepPurple"
          />
        </div>

        {/* Waitlist Section */}
        {showWaitlist && (
          <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
            <div className="bg-slate-50/50 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-brand-purple" />
                  New Applications
                </h2>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="text-slate-400 hover:text-slate-600 h-8 px-2"
                onClick={() => setShowWaitlist(false)}
              >
                Hide
              </Button>
            </div>
            
            <div className="overflow-x-auto">
              {waitlistLoading ? (
                <div className="text-center py-20 flex flex-col items-center justify-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-2 border-brand-purple border-t-transparent"></div>
                  <p className="text-sm font-medium text-slate-500 mt-4">Fetching active applications...</p>
                </div>
              ) : waitlistEntries.length === 0 ? (
                <div className="text-center py-20 italic text-slate-400">
                  No pending ambassador applications at the moment.
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader className="bg-slate-50">
                      <TableRow className="hover:bg-transparent -mb-px">
                        <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Applicant</TableHead>
                        <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Education / Locale</TableHead>
                        <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Applied on</TableHead>
                        <TableHead className="px-5 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap">Management Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-slate-50 bg-white">
                      {waitlistEntries.map((entry) => (
                        <TableRow key={entry.id} className="hover:bg-brand-light transition-colors duration-150">
                          <TableCell className="px-5 py-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-brand-light text-brand-purple flex items-center justify-center text-xs font-bold flex-shrink-0">
                                {entry.name[0]?.toUpperCase() || '?'}
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-slate-800">{entry.name}</p>
                                <p className="text-xs text-slate-400 mt-0.5">{entry.email}</p>
                                <p className="text-xs text-slate-400 mt-0.5">{entry.phone}</p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="px-5 py-4">
                            <p className="text-sm font-semibold text-slate-800 flex items-center gap-1.5">
                              <GraduationCap className="h-3.5 w-3.5 text-brand-purple/50" />
                              {entry.college || 'Not Specified'}
                            </p>
                            <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
                              <MapPin className="h-3 w-3 opacity-40" />
                              {entry.city || 'No City'}
                            </p>
                          </TableCell>
                          <TableCell className="px-5 py-4">
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-50 text-slate-600 border border-slate-200">
                              {new Date(entry.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                            </span>
                          </TableCell>
                          <TableCell className="px-5 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                className="bg-brand-purple hover:opacity-90 text-white h-8 px-3 text-xs font-bold shadow-sm"
                                onClick={() => handleApproveWaitlist(entry.id)}
                                disabled={approvingWaitlistId === entry.id || rejectingWaitlistId === entry.id}
                              >
                                {approvingWaitlistId === entry.id ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  "Approve"
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-600 hover:border-red-200 h-8 px-3 text-xs font-bold transition-all shadow-sm"
                                onClick={() => handleRejectWaitlist(entry.id)}
                                disabled={approvingWaitlistId === entry.id || rejectingWaitlistId === entry.id}
                              >
                                {rejectingWaitlistId === entry.id ? (
                                  <RefreshCw className="w-3 h-3 animate-spin" />
                                ) : (
                                  "Reject"
                                )}
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                      {(waitlistEntries.length === 0 || waitlistPage >= Math.ceil(waitlistTotal / waitlistPageSize) || waitlistTotal === 0) && (
                        <TableRow className="hover:bg-transparent border-0">
                          <TableCell colSpan={4} className="py-12 text-center border-0">
                            <div className="flex flex-col items-center gap-2">
                              <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100">
                                <UserPlus className="w-5 h-5 text-slate-400" />
                              </div>
                              <p className="text-sm font-semibold text-slate-700">No more applications</p>
                              <p className="text-xs font-medium text-slate-400 border-none m-0 p-0 shadow-none ring-0 outline-none">Showing all {waitlistTotal} of {waitlistTotal} applications</p>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                  <div className="px-6 border-t border-slate-100 bg-slate-50/10">
                    <Pagination
                      currentPage={waitlistPage}
                      pageSize={waitlistPageSize}
                      totalItems={waitlistTotal}
                      totalPages={Math.ceil(waitlistTotal / waitlistPageSize)}
                      onPageChange={setWaitlistPage}
                      onPageSizeChange={setWaitlistPageSize}
                      itemLabel="applications"
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Search and Ambassadors Table */}
        <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
          <div className="bg-slate-50/50 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Active Campus Ambassadors</h2>
            <div className="relative w-72">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400 w-3.5 h-3.5" />
              <Input
                placeholder="Find by name, college..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9 h-9 text-xs border-slate-200 bg-white focus:ring-brand-purple focus:border-brand-purple rounded-lg shadow-sm"
              />
            </div>
          </div>
          <div className="overflow-x-auto">
            <Table className="min-w-full divide-y divide-slate-100">
              <TableHeader className="bg-slate-50">
                <TableRow className="hover:bg-transparent -mb-px">
                  <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Ambassador Identity</TableHead>
                  <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Organization / Region</TableHead>
                  <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Referral Program</TableHead>
                  <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider w-32">Total Groups</TableHead>
                  <TableHead className="px-5 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap w-32 pr-10">Profile</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-50 bg-white">
                {ambassadors.map((ambassador) => {
                  return (
                    <TableRow key={ambassador.id} className="hover:bg-slate-50 transition-colors duration-150">
                      <TableCell className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-brand-light text-brand-purple flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {ambassador.name[0]?.toUpperCase() || '?'}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{ambassador.name}</p>
                            <p className="text-xs text-slate-400 mt-0.5">{ambassador.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-5 py-4">
                        <p className="text-sm font-semibold text-slate-800">{ambassador.college}</p>
                        <p className="text-xs text-slate-400 mt-0.5">{ambassador.city || 'No Region'}</p>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-left">
                        <span className="font-mono text-xs bg-brand-light text-brand-purple px-2.5 py-1 rounded-lg">
                          {ambassador.referralCode}
                        </span>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-center">
                        <span className="w-8 h-8 rounded-full bg-brand-light text-brand-purple text-xs font-bold inline-flex items-center justify-center">
                          {ambassador.totalGroups ?? (ambassador as any)._count?.groups ?? 0}
                        </span>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-right pr-10">
                        <Link to={`/admin/ambassadors/${ambassador.id}`}>
                          <span className="text-sm font-medium text-brand-purple hover:text-brand-dark hover:underline transition-colors cursor-pointer inline-flex items-center gap-1">
                            Details <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </Link>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {(ambassadors.length === 0 || ambassadorPage >= Math.ceil(ambassadorsTotal / ambassadorPageSize) || ambassadorsTotal === 0) && (
                  <TableRow className="hover:bg-transparent border-0">
                    <TableCell colSpan={5} className="py-12 text-center border-0">
                      <div className="flex flex-col items-center gap-2">
                        <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100">
                          <Users className="w-5 h-5 text-slate-400" />
                        </div>
                        <p className="text-sm font-semibold text-slate-700">No more ambassadors</p>
                        <p className="text-xs font-medium text-slate-400 border-none m-0 p-0 shadow-none ring-0 outline-none">Showing all {ambassadorsTotal} of {ambassadorsTotal} ambassadors</p>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <div className="px-6 py-4 bg-slate-50/10 border-t border-slate-100">
              <Pagination
                currentPage={ambassadorPage}
                pageSize={ambassadorPageSize}
                totalItems={ambassadorsTotal}
                totalPages={Math.ceil(ambassadorsTotal / ambassadorPageSize)}
                onPageChange={setAmbassadorPage}
                onPageSizeChange={setAmbassadorPageSize}
                itemLabel="ambassadors"
              />
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
