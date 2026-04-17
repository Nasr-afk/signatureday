import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { adminApi } from '@/services/adminApi';
import { type GroupRowItem } from '@/services/manageGroupsApi';
import { manageGroupsApi } from '@/services/manageGroupsApi';
import { Eye, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { PageHeader } from '@/components/admin/PageHeader';
import { Pagination } from '@/components/admin/Pagination';

export default function ManageGroupsDirect() {
  const navigate = useNavigate();
  const [groups, setGroups] = useState<GroupRowItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  const handleToggleContactStatus = async (groupId: string, nextStatus: 'not_contacted' | 'contacted') => {
    const prev = groups;
    setGroups((cur) =>
      cur.map((g) =>
        g.id === groupId
          ? { ...g, contactStatus: nextStatus, contactedAt: nextStatus === 'contacted' ? new Date().toISOString() : null }
          : g
      )
    );
    try {
      await manageGroupsApi.updateGroupContactStatus(groupId, nextStatus);
    } catch (e: unknown) {
      setGroups(prev);
      const err = e as { message?: string };
      toast.error(err?.message || 'Failed to update contact status');
    }
  };

  const orderStatusLabel = (status?: string | null) => {
    if (!status) return 'NO ORDER';
    switch (status) {
      case 'new': return 'NEW';
      case 'in_progress': return 'IN PROGRESS';
      case 'ready': return 'READY';
      case 'shipped': return 'SHIPPED';
      case 'delivered': return 'DELIVERED';
      case 'out_for_delivery': return 'OUT FOR DELIVERY';
      case 'pending': return 'PENDING';
      default: return String(status).replace(/_/g, ' ').toUpperCase();
    }
  };

  const orderStatusClasses = (status?: string | null) => {
    switch (status) {
      case 'new':
        return 'bg-brand-light text-brand-purple border-brand-purple/20';
      case 'in_progress':
        return 'bg-orange-50 text-brand-orange border-brand-orange/20';
      case 'ready':
        return 'bg-pink-50 text-brand-pink border-brand-pink/20';
      case 'shipped':
        return 'bg-indigo-600 text-white border-indigo-700';
      case 'delivered':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'out_for_delivery':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'pending':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-slate-50 text-slate-600 border-slate-200';
    }
  };

  const contactLabel = (status?: 'not_contacted' | 'contacted') =>
    status === 'contacted' ? 'CONTACTED' : 'NOT CONTACTED';

  const contactClasses = (status?: 'not_contacted' | 'contacted') =>
    status === 'contacted'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
      : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100';

  const handleDelete = async (groupId: string) => {
    if (!window.confirm('Are you sure you want to delete this group? This action cannot be undone.')) {
      return;
    }
    
    try {
      await manageGroupsApi.deleteGroup(groupId);
      toast.success('Group deleted successfully');
      setGroups(groups.filter(g => g.id !== groupId));
      setTotal(prev => prev - 1);
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err?.message || 'Failed to delete group');
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const res = await manageGroupsApi.listDirectGroups(page, pageSize);
        setGroups(res.items || []);
        setTotal(res.total ?? res.items?.length ?? 0);
      } catch (e: unknown) {
        const err = e as { status?: number; message?: string };
        if (err?.status === 401 || err?.status === 403) {
          toast.error('Please sign in as admin');
          navigate('/admin/order');
        } else {
          toast.error((err?.message as string) || 'Failed to load direct groups');
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [navigate, page, pageSize]);

  return (
    <>
      <div>
        <div className="flex items-center gap-2 text-sm text-slate-500 mb-4">
          <button onClick={() => navigate(-1)} className="hover:text-brand-purple transition-colors">
            ← Back
          </button>
          <span>/</span>
          <span className="text-slate-400">Manage Groups</span>
          <span>/</span>
          <span className="font-medium text-slate-700">User Created</span>
        </div>
        <PageHeader
          title="User Created Groups"
          subtitle="Groups created directly by users without an ambassador referral."
        />
      </div>

      <TooltipProvider delayDuration={300}>
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden mt-6">
          <div className="overflow-x-auto">
            <Table className="min-w-full divide-y divide-slate-100">
              <TableHeader className="bg-slate-50">
                <TableRow className="hover:bg-transparent -mb-px">
                  <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Team/Group Name</TableHead>
                  <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">View Group</TableHead>
                  <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Group Leader</TableHead>
                  <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Members</TableHead>
                  <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Created At</TableHead>
                  <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Delivery Status</TableHead>
                  <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Contact</TableHead>
                  <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider w-16">View</TableHead>
                  <TableHead className="px-5 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider w-16 pr-10">Delete</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-50 bg-white">
                {loading && (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center text-slate-400 py-20">
                      <div className="flex flex-col items-center justify-center space-y-3">
                        <div className="animate-spin rounded-full h-8 w-8 border-2 border-brand-purple border-t-transparent"></div>
                        <span className="text-sm font-medium text-slate-600">Loading groups...</span>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
                {!loading && groups.map((g) => (
                    <TableRow key={g.id} className="hover:bg-brand-light transition-colors duration-150">
                      <TableCell className="px-5 py-4 text-sm font-medium text-slate-800">
                        <div className="flex items-center gap-2">
                          {g.lastActivityAt && (Date.now() - new Date(g.lastActivityAt).getTime()) < 24 * 60 * 60 * 1000 && (
                            <span
                              title={`New activity: ${format(new Date(g.lastActivityAt), 'MMM dd, h:mm a')}`}
                              className="inline-flex items-center gap-1 bg-green-50 text-green-700 text-[10px] font-bold px-1.5 py-0.5 rounded-full border border-green-200 shrink-0"
                            >
                              <span className="relative flex h-1.5 w-1.5">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-green-500"></span>
                              </span>
                              NEW
                            </span>
                          )}
                          {g.teamName}
                        </div>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-center">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <a
                              href={g.groupLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center text-brand-purple hover:text-brand-dark hover:underline font-mono text-xs bg-brand-light px-2.5 py-1 rounded-lg transition-colors"
                            >
                              {g.groupCode.slice(0, 8)}...
                            </a>
                          </TooltipTrigger>
                          <TooltipContent>Open Group in Editor</TooltipContent>
                        </Tooltip>
                      </TableCell>
                      <TableCell className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-brand-light text-brand-purple flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {g.creatorName[0]?.toUpperCase() || '?'}
                          </div>
                          <div>
                            <p className="text-sm font-semibold text-slate-800">{g.creatorName}</p>
                            {(g.creatorEmail !== '—' || g.creatorPhone !== '—') && (
                              <p className="text-xs text-slate-400 mt-0.5">
                                {g.creatorEmail !== '—' && g.creatorEmail}
                                {g.creatorEmail !== '—' && g.creatorPhone !== '—' && ' · '}
                                {g.creatorPhone !== '—' && g.creatorPhone}
                              </p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-center">
                        <span className="inline-flex items-center justify-center px-2.5 h-8 rounded-full text-xs font-bold bg-brand-light text-brand-purple">
                          {g.membersJoined} / {g.totalMembers}
                        </span>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-center text-xs text-slate-500 whitespace-nowrap">
                        {g.createdAt
                          ? format(new Date(g.createdAt), 'MMM dd, yyyy h:mm a')
                          : '—'}
                      </TableCell>
                      <TableCell className="px-5 py-4 text-center">
                        <span
                          className={cn(
                            'inline-flex items-center justify-center px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap',
                            orderStatusClasses(g.orderStatus ?? null)
                          )}
                          title={g.orderStatusUpdatedAt ? `Last order: ${format(new Date(g.orderStatusUpdatedAt), 'MMM dd, yyyy h:mm a')}` : undefined}
                        >
                          {orderStatusLabel(g.orderStatus ?? null)}
                        </span>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-center">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className={cn(
                                'h-6 px-2.5 rounded-full border text-[10px] font-extrabold tracking-wide transition-colors',
                                contactClasses(g.contactStatus || 'not_contacted')
                              )}
                              onClick={() =>
                                handleToggleContactStatus(
                                  g.id,
                                  (g.contactStatus || 'not_contacted') === 'contacted' ? 'not_contacted' : 'contacted'
                                )
                              }
                            >
                              {contactLabel(g.contactStatus || 'not_contacted')}
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="left">
                            {(g.contactStatus || 'not_contacted') === 'contacted'
                              ? 'Click to mark as Not contacted'
                              : 'Click to mark as Contacted'}
                          </TooltipContent>
                        </Tooltip>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-center">
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="p-2 rounded-lg text-slate-400 hover:text-brand-purple hover:bg-brand-light transition-all h-8 w-8"
                                onClick={() => navigate(`/admin/manage-groups/group/${g.id}`)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="left">View Group Members</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </TableCell>
                      <TableCell className="px-5 py-4 text-right pr-10">
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="p-2 rounded-lg text-slate-400 hover:text-brand-purple hover:bg-brand-light transition-all h-8 w-8"
                                onClick={() => handleDelete(g.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent side="left">Delete Group</TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </TableCell>
                    </TableRow>
                  ))}
                {!loading && (groups.length === 0 || page >= Math.ceil(total / pageSize) || total === 0) && (
                  <TableRow className="hover:bg-transparent border-0">
                    <TableCell colSpan={9} className="py-12 text-center border-0">
                      <div className="flex flex-col items-center gap-2">
                        <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100">
                          <Users className="w-5 h-5 text-slate-400" />
                        </div>
                        <p className="text-sm font-semibold text-slate-700">No more groups</p>
                        <p className="text-xs font-medium text-slate-400 border-none m-0 p-0 shadow-none ring-0 outline-none">Showing all {total} of {total} groups</p>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {total > 0 && (
            <div className="px-6 border-t border-slate-100 bg-slate-50/30">
              <Pagination
                currentPage={page}
                totalPages={Math.ceil(total / pageSize)}
                onPageChange={setPage}
                totalItems={total}
                pageSize={pageSize}
                onPageSizeChange={setPageSize}
              />
            </div>
          )}
        </div>
      </TooltipProvider>
    </>
  );
}
