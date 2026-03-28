import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { CheckCircle, Clock, DollarSign, ArrowLeft, User, Mail, Phone, MapPin, GraduationCap, Award, Users, Wallet, Calendar, ExternalLink, ShieldCheck, RefreshCw, ChevronRight } from 'lucide-react';
import {
  getAmbassador,
  getAmbassadorRewards,
  getAmbassadorGroups,
  AmbassadorResponse,
  AmbassadorRewardItem,
  AmbassadorGroupItem,
  Paginated,
} from '@/lib/ambassadorApi';
import { paymentsApi } from '@/lib/api';
import { ambassadorAdminApi } from '@/services/ambassadorAdminApi';
import { adminApi } from '@/services/adminApi';
import { toast } from 'sonner';
import { PageHeader } from '@/components/admin/PageHeader';
import { BackButton } from '@/components/admin/BackButton';
import { Breadcrumb } from '@/components/admin/Breadcrumb';
import { MetricCard } from '@/components/admin/MetricCard';
import { cn } from '@/lib/utils';

export default function AmbassadorDetails() {
  const { ambassadorId } = useParams<{ ambassadorId: string }>();
  const navigate = useNavigate();

  const [ambassador, setAmbassador] = useState<AmbassadorResponse | null>(null);
  const [rewards, setRewards] = useState<AmbassadorRewardItem[]>([]);
  const [groups, setGroups] = useState<AmbassadorGroupItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [payingRewardId, setPayingRewardId] = useState<string | null>(null);

  const loadData = async () => {
    if (!ambassadorId) {
      navigate('/admin/ambassadors');
      return;
    }

    try {
      setLoading(true);
      const amb = await getAmbassador(ambassadorId);
      setAmbassador(amb);

      const res: Paginated<AmbassadorRewardItem> = await getAmbassadorRewards(ambassadorId, 1, 200);
      setRewards(res.items || []);
      const groupsRes: Paginated<AmbassadorGroupItem> = await getAmbassadorGroups(ambassadorId, 1, 200);
      setGroups(groupsRes.items || []);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load ambassador details');
      navigate('/admin/ambassadors');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ambassadorId]);

  const handleUpdateStatus = async (rewardId: string, status: 'Pending' | 'Approved' | 'Paid') => {
    try {
      await ambassadorAdminApi.updateRewardStatus(rewardId, status);
      await loadData();
      toast.success(`Reward status updated to ${status}`);
    } catch (e: any) {
      toast.error(e?.message || 'Failed to update reward status');
    }
  };

  const loadRazorpayScript = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (document.getElementById('razorpay-sdk')) return resolve(true);
      const script = document.createElement('script');
      script.id = 'razorpay-sdk';
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(true);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleMarkAsPaid = async (rewardId: string) => {
    const reward = rewards.find((r) => r.id === rewardId);
    if (!reward) {
      toast.error('Reward not found');
      return;
    }

    if (!ambassador?.id) return;

    if (!ambassador.upiId) {
      toast.error('Ambassador has no UPI ID set. Ask them to update their profile.');
      return;
    }

    const amountPaise = Math.round((reward.rewardAmount || 0) * 100);
    if (!amountPaise || amountPaise <= 0) {
      toast.error('Invalid reward amount');
      return;
    }

    try {
      setPayingRewardId(rewardId);

      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded) {
        throw new Error('Failed to load Razorpay SDK');
      }

      const rpOrder = await paymentsApi.createOrder(amountPaise, `reward_${reward.id}`, {
        type: 'ambassadorReward',
        rewardId: reward.id,
        ambassadorId: ambassador.id,
      });

      const { keyId } = await paymentsApi.getKey();

      const options: any = {
        key: keyId,
        amount: rpOrder.amount,
        currency: 'INR',
        name: 'Signature Day',
        description: `Ambassador reward for ${ambassador.name}`,
        order_id: rpOrder.id,
        prefill: {
          name: ambassador.name,
          email: ambassador.email,
        },
        notes: {
          rewardId: reward.id,
          ambassadorId: ambassador.id,
        },
        handler: async (response: any) => {
          try {
            const verify = await paymentsApi.verify({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              clientOrderId: `REWARD-${reward.id}`,
              email: ambassador.email,
              name: ambassador.name,
              amount: amountPaise,
            });

            if (!verify.valid) {
              toast.error('Payment verification failed');
              return;
            }

            await adminApi.markPayoutPaid(reward.id, response.razorpay_payment_id, 'razorpay');
            toast.success('Reward paid via Razorpay');
            await loadData();
          } catch (e: any) {
            console.error('Failed to finalize ambassador payout:', e);
            toast.error(e?.message || 'Failed to finalize payout');
          } finally {
            setPayingRewardId(null);
          }
        },
        modal: {
          ondismiss: () => {
            setPayingRewardId(null);
            toast.info('Razorpay payment cancelled');
          },
        },
        theme: { color: '#7C3AED' },
      };

      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } catch (e: any) {
      console.error('Razorpay payout error:', e);
      setPayingRewardId(null);
      toast.error(e?.message || 'Failed to start Razorpay payment');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex flex-col items-center">
          <div className="animate-spin rounded-full h-8 w-8 border-2 border-brand-purple border-t-transparent"></div>
          <p className="text-sm font-medium text-slate-500 mt-4">Loading ambassador details…</p>
        </div>
      </div>
    );
  }

  if (!ambassador) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <Card className="max-w-md w-full border-slate-100 shadow-xl">
          <CardContent className="p-12 text-center">
            <div className="h-16 w-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-6">
              <User className="h-8 w-8" />
            </div>
            <h3 className="text-xl font-bold text-slate-900 mb-2">Ambassador Not Found</h3>
            <p className="text-slate-500 text-sm mb-8">The ambassador record you're looking for doesn't exist or has been removed.</p>
            <Button className="w-full bg-brand-purple hover:bg-brand-dark" onClick={() => navigate('/admin/ambassadors')}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Return to Directory
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const totalRewards = rewards.reduce((s, r) => s + (r.rewardAmount || 0), 0);
  const totalMembers = rewards.reduce((s, r) => s + (r.memberCount || 0), 0);

  return (
    <>
      <div className="space-y-4 mb-6">
        <BackButton fallbackPath="/admin/ambassadors" />
        <Breadcrumb 
          items={[
            { label: 'Ambassadors', path: '/admin/ambassadors' },
            { label: 'Profile' }
          ]} 
        />
        <PageHeader
          title={ambassador.name}
          subtitle={`Partner since ${new Date(ambassador.createdAt || Date.now()).toLocaleDateString()}`}
          actions={
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                className="gap-2 border-slate-200 shadow-sm"
                onClick={loadData}
              >
                <RefreshCw className="h-4 w-4" />
                Refresh Profile
              </Button>
              <Button 
                variant="outline" 
                size="sm"
                className="border-slate-200 shadow-sm"
                onClick={() => navigate('/admin/ambassadors')}
              >
                Back
              </Button>
            </div>
          }
        />
      </div>

      <div className="space-y-8">
        {/* Profile Info Header */}
        <div className="bg-white rounded-xl border border-slate-100 shadow-sm p-6 overflow-hidden relative">
          <div className="absolute top-0 right-0 p-8 opacity-[0.03] pointer-events-none">
            <User className="h-32 w-32" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Ambassador Contact</span>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center text-sm font-bold text-slate-900">
                  <Mail className="h-3.5 w-3.5 mr-2 text-brand-purple" />
                  {ambassador.email}
                </div>
                <div className="flex items-center text-xs font-semibold text-slate-600">
                  <Phone className="h-3 w-3 mr-2 opacity-40" />
                  {ambassador.phone || 'No phone set'}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Campus Affiliate</span>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center text-sm font-bold text-slate-900">
                  <GraduationCap className="h-3.5 w-3.5 mr-2 text-brand-purple" />
                  {ambassador.college || 'Direct Partner'}
                </div>
                <div className="flex items-center text-xs font-semibold text-slate-600">
                  <MapPin className="h-3 w-3 mr-2 opacity-40" />
                  {ambassador.city || 'Global'}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Program Identity</span>
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center">
                  <Badge variant="outline" className="bg-brand-light text-brand-purple border-brand-purple/20 font-mono font-bold px-3 py-1 text-sm shadow-sm ring-1 ring-brand-purple/10 ring-offset-1">
                    {ambassador.referralCode}
                  </Badge>
                </div>
                <span className="text-[10px] text-slate-400 font-medium">Refferal identifier</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">Settlement Details</span>
              <div className="flex flex-col gap-1.5">
                {ambassador.upiId ? (
                  <div className="flex items-center text-sm font-bold text-brand-purple bg-brand-light px-2 py-1 rounded border border-dashed border-brand-purple/30 w-fit">
                    <Wallet className="h-3.5 w-3.5 mr-2" />
                    {ambassador.upiId}
                  </div>
                ) : (
                  <span className="text-xs text-slate-400 italic">No UPI ID configured</span>
                )}
                <span className="text-[10px] text-slate-400 font-medium uppercase tracking-tight">Active for payouts</span>
              </div>
            </div>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <MetricCard
            title="Total Referrals"
            value={rewards.length}
            icon={Users}
            className="shadow-sm border-slate-100 rounded-xl"
            subtitle="Successful groups referred"
          />
          <MetricCard
            title="Avg Members"
            value={(totalMembers / (rewards.length || 1)).toFixed(1)}
            icon={ShieldCheck}
            className="shadow-sm border-slate-100 rounded-xl"
            subtitle="Per group join rate"
          />
          <MetricCard
            title="Lifetime Revenue"
            value={totalRewards}
            unit="₹"
            icon={Award}
            className="shadow-sm border-slate-100 rounded-xl border-l-brand-purple"
            subtitle="Calculated payout total"
          />
        </div>

        {/* Groups Content */}
        <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
          <div className="bg-slate-50/50 px-6 py-4 border-b border-slate-100">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Referred Active Groups</h2>
          </div>
          <div className="overflow-x-auto">
            {groups.length === 0 ? (
              <div className="p-20 text-center italic text-slate-400">No active groups joined under this code yet.</div>
            ) : (
              <Table>
                <TableHeader className="bg-slate-50/30">
                  <TableRow className="hover:bg-transparent border-b border-slate-100">
                    <TableHead className="py-4 px-6 font-bold text-slate-900 text-[11px] uppercase tracking-tighter">Group / Team Name</TableHead>
                    <TableHead className="font-bold text-slate-900 text-[11px] uppercase tracking-tighter text-center">Lifecycle Status</TableHead>
                    <TableHead className="font-bold text-slate-900 text-[11px] uppercase tracking-tighter">Participation Progress</TableHead>
                    <TableHead className="font-bold text-slate-900 text-[11px] uppercase tracking-tighter text-right px-6 whitespace-nowrap">Created Date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {groups.map((group) => (
                    <TableRow key={group.id} className="hover:bg-slate-50/20 transition-colors border-b border-slate-50 last:border-0">
                      <TableCell className="py-4 px-6 font-bold text-slate-900">
                        <Link
                          to={`/admin/manage-groups/group/${group.id}`}
                          className="hover:text-brand-purple hover:underline transition-colors flex items-center gap-1 w-fit"
                          title="View group members"
                        >
                          {group.name}
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                        </Link>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-bold uppercase tracking-tighter text-[10px] px-2 py-0.5",
                            group.status === 'paid' ? 'bg-green-50 text-green-700 border-green-100' : 'bg-brand-light text-brand-purple border-brand-purple/20'
                          )}
                        >
                          {group.status === 'paid' ? 'Completed' : 'Active'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="space-y-1.5 w-48">
                          <div className="flex items-center justify-between text-[10px] font-bold text-slate-500">
                            <span>{group.currentMemberCount} Joined</span>
                            <span>{Math.round((group.currentMemberCount / (group.totalMembers || 1)) * 100)}%</span>
                          </div>
                          <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden border border-slate-50 shadow-inner">
                            <div
                              className="h-full bg-brand-purple transition-all duration-500 rounded-full"
                              style={{ width: `${Math.min(100, (group.currentMemberCount / (group.totalMembers || 1)) * 100)}%` }}
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="text-right px-6 text-xs font-semibold text-slate-500">{new Date(group.createdAt).toLocaleDateString()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>

        {/* Payouts Section */}
        <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
          <div className="bg-slate-50/50 px-6 py-4 border-b border-slate-100">
            <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Financial Records & Payouts</h2>
          </div>
          <div className="overflow-x-auto">
            {rewards.length === 0 ? (
              <div className="p-20 text-center italic text-slate-400">No financial records generated for this profile.</div>
            ) : (
              <Table>
                <TableHeader className="bg-slate-50/30">
                  <TableRow className="hover:bg-transparent border-b border-slate-100">
                    <TableHead className="py-4 px-6 font-bold text-slate-900 text-[11px] uppercase tracking-tighter">Earning Source</TableHead>
                    <TableHead className="font-bold text-slate-900 text-[11px] uppercase tracking-tighter text-center">Reward (INR)</TableHead>
                    <TableHead className="font-bold text-slate-900 text-[11px] uppercase tracking-tighter">Settlement Status</TableHead>
                    <TableHead className="font-bold text-slate-900 text-[11px] uppercase tracking-tighter">Generated</TableHead>
                    <TableHead className="font-bold text-slate-900 text-[11px] uppercase tracking-tighter text-right px-6 whitespace-nowrap">Payout Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rewards.map((reward) => (
                    <TableRow key={reward.id} className="hover:bg-slate-50/20 transition-colors border-b border-slate-50 last:border-0">
                      <TableCell className="py-4 px-6">
                        <div className="flex flex-col">
                          <span className="font-bold text-slate-900">{reward.groupName}</span>
                          <span className="text-[10px] text-slate-400 font-medium">{reward.memberCount} active participants</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-center font-mono font-bold text-slate-900">₹{reward.rewardAmount.toLocaleString('en-IN')}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-bold uppercase tracking-tighter text-[10px] px-2 py-0.5 shadow-sm",
                            (reward.status.toLowerCase() === 'paid')
                              ? 'bg-green-50 text-green-700 border-green-100'
                              : (reward.status.toLowerCase() === 'approved')
                                ? 'bg-blue-50 text-blue-700 border-blue-100'
                                : 'bg-orange-50 text-orange-700 border-orange-100'
                          )}
                        >
                          {reward.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-slate-500">{new Date(reward.createdAt).toLocaleDateString()}</TableCell>
                      <TableCell className="text-right px-6">
                        <div className="flex justify-end gap-2">
                          {(reward.status === 'Pending' || reward.status === 'pending') && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 px-3 text-[11px] font-bold border-slate-200 hover:bg-slate-50 shadow-sm"
                              onClick={() => handleUpdateStatus(reward.id, 'Approved')}
                            >
                              Approve
                            </Button>
                          )}
                          {reward.status !== 'Paid' && reward.status !== 'paid' && (
                            <Button
                              size="sm"
                              className="h-8 px-3 text-[11px] font-bold bg-brand-purple hover:bg-brand-dark text-white shadow-sm shadow-brand-purple/10"
                              onClick={() => handleMarkAsPaid(reward.id)}
                              disabled={payingRewardId === reward.id}
                            >
                              {payingRewardId === reward.id ? (
                                <RefreshCw className="w-3 h-3 animate-spin" />
                              ) : (
                                "Process Payout"
                              )}
                            </Button>
                          )}
                          {(reward.status === 'Paid' || reward.status === 'paid') && (
                            <span className="text-[10px] font-bold text-green-600 flex items-center bg-green-50 px-2 py-1 rounded">
                              <CheckCircle className="h-3 w-3 mr-1.5" />
                              Settled
                            </span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
