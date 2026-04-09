import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { manageGroupsApi, type AmbassadorWithGroupsItem, type GroupRowItem } from '@/services/manageGroupsApi';
import { Users, UserCheck, Eye } from 'lucide-react';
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

export default function ManageGroupsAmbassadorLed() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const ambassadorId = searchParams.get('ambassadorId');

  const [ambassadors, setAmbassadors] = useState<AmbassadorWithGroupsItem[]>([]);
  const [groups, setGroups] = useState<GroupRowItem[]>([]);
  const [loadingAmbassadors, setLoadingAmbassadors] = useState(true);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [selectedAmbassadorName, setSelectedAmbassadorName] = useState<string | null>(null);
  const [groupsPage, setGroupsPage] = useState(1);
  const [groupsPageSize, setGroupsPageSize] = useState(20);
  const [groupsTotal, setGroupsTotal] = useState(0);

  useEffect(() => {
    const load = async () => {
      try {
        setLoadingAmbassadors(true);
        const res = await manageGroupsApi.listAmbassadorsWithGroups();
        setAmbassadors(res.items || []);
      } catch (e: unknown) {
        const err = e as { status?: number; message?: string };
        if (err?.status === 401 || err?.status === 403) {
          toast.error('Please sign in as admin');
          navigate('/admin/order');
        } else {
          toast.error((err?.message as string) || 'Failed to load ambassadors');
        }
      } finally {
        setLoadingAmbassadors(false);
      }
    };
    load();
  }, [navigate]);

  useEffect(() => {
    if (!ambassadorId) {
      setGroups([]);
      setSelectedAmbassadorName(null);
      setGroupsTotal(0);
      return;
    }
    setGroupsPage(1);
  }, [ambassadorId]);

  useEffect(() => {
    if (!ambassadorId) return;
    const load = async () => {
      try {
        setLoadingGroups(true);
        const res = await manageGroupsApi.listAmbassadorGroups(
          ambassadorId,
          groupsPage,
          groupsPageSize
        );
        setGroups(res.items || []);
        setGroupsTotal(res.total ?? res.items?.length ?? 0);
      } catch (e: unknown) {
        const err = e as { status?: number; message?: string };
        if (err?.status === 401 || err?.status === 403) {
          toast.error('Please sign in as admin');
          navigate('/admin/order');
        } else {
          toast.error((err?.message as string) || 'Failed to load groups');
        }
      } finally {
        setLoadingGroups(false);
      }
    };
    load();
  }, [ambassadorId, navigate, groupsPage, groupsPageSize]);

  useEffect(() => {
    if (!ambassadorId || ambassadors.length === 0) return;
    const amb = ambassadors.find((a) => a.id === ambassadorId);
    setSelectedAmbassadorName(amb?.ambassadorName ?? null);
  }, [ambassadorId, ambassadors]);

  const handleViewGroups = (id: string) => {
    navigate(`/admin/manage-groups/ambassador-led?ambassadorId=${encodeURIComponent(id)}`);
  };

  const showGroupsSection = Boolean(ambassadorId);

  return (
    <>
      <div>
        <div className="flex items-center gap-2 text-sm text-slate-500 mb-4">
          <button onClick={() => showGroupsSection ? navigate('/admin/manage-groups/ambassador-led') : navigate(-1)} className="hover:text-brand-purple transition-colors font-medium">
            ← Back
          </button>
          <span>/</span>
          <span className="text-slate-400">Manage Groups</span>
          <span>/</span>
          {showGroupsSection ? (
            <>
              <button className="text-slate-400 hover:text-brand-purple transition-colors font-medium" onClick={() => navigate('/admin/manage-groups/ambassador-led')}>
                Ambassador Led
              </button>
              <span>/</span>
              <span className="font-medium text-slate-700">{selectedAmbassadorName || 'Groups'}</span>
            </>
          ) : (
            <span className="font-medium text-slate-700">Ambassador Led</span>
          )}
        </div>
        <PageHeader
          title={showGroupsSection ? `Groups for ${selectedAmbassadorName}` : "Ambassador Led Groups"}
          subtitle={showGroupsSection ? `Viewing groups referred by ${selectedAmbassadorName}.` : "Manage and view groups associated with your ambassadors."}
        />
      </div>

      <TooltipProvider delayDuration={300}>
        {!showGroupsSection && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="min-w-full divide-y divide-slate-100">
                <TableHeader className="bg-slate-50">
                  <TableRow className="hover:bg-transparent -mb-px">
                    <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Ambassador Name</TableHead>
                    <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Referral Code</TableHead>
                    <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Groups Count</TableHead>
                    <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Members</TableHead>
                    <TableHead className="px-5 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="divide-y divide-slate-50 bg-white">
                  {loadingAmbassadors && (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-slate-400 py-20">
                        <div className="flex flex-col items-center justify-center space-y-3">
                          <div className="animate-spin rounded-full h-8 w-8 border-2 border-brand-purple border-t-transparent"></div>
                          <span className="text-sm font-medium text-slate-600">Loading ambassadors...</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                  {!loadingAmbassadors && ambassadors.map((a) => (
                      <TableRow key={a.id} className="hover:bg-brand-light transition-colors duration-150">
                        <TableCell className="px-5 py-4 font-medium text-slate-900">
                          <div className="flex items-center">
                            <div className="h-8 w-8 rounded-full bg-brand-light border border-brand-purple/20 flex items-center justify-center mr-3 text-brand-purple">
                              <UserCheck className="h-4 w-4" />
                            </div>
                            <span className="font-semibold text-sm">{a.ambassadorName}</span>
                          </div>
                        </TableCell>
                        <TableCell className="px-5 py-4 text-center">
                          <span className="font-mono text-xs bg-brand-light text-brand-purple px-2.5 py-1 rounded-lg">
                            {a.referralCode}
                          </span>
                        </TableCell>
                        <TableCell className="px-5 py-4 text-center">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-50 text-slate-700 border border-slate-200">
                            {a.groupsCount}
                          </span>
                        </TableCell>
                        <TableCell className="px-5 py-4 text-center">
                          <span className="inline-flex items-center justify-center w-8 h-8 rounded-full text-xs font-bold bg-brand-light text-brand-purple">
                            {a.totalMembersJoined}
                          </span>
                        </TableCell>
                        <TableCell className="px-5 py-4 text-right">
                          <Button 
                            variant="outline" 
                            size="sm" 
                            onClick={() => handleViewGroups(a.id)}
                            className="text-xs h-8 px-3 border-brand-purple/30 text-brand-purple hover:bg-brand-light font-semibold transition-all rounded-lg"
                          >
                            View Groups
                          </Button>
                        </TableCell>
                      </TableRow>
                  ))}
                  {!loadingAmbassadors && (ambassadors.length === 0 || true) && (
                    <TableRow className="hover:bg-transparent border-0">
                      <TableCell colSpan={5} className="py-12 text-center border-0">
                        <div className="flex flex-col items-center gap-2">
                          <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100">
                            <Users className="w-5 h-5 text-slate-400" />
                          </div>
                          <p className="text-sm font-semibold text-slate-700">No more ambassadors</p>
                          <p className="text-xs font-medium text-slate-400 border-none m-0 p-0 shadow-none ring-0 outline-none">Showing all {ambassadors.length} of {ambassadors.length} ambassadors</p>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {showGroupsSection && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <div className="overflow-x-auto">
                <Table className="min-w-full divide-y divide-slate-100">
                  <TableHeader className="bg-slate-50">
                    <TableRow className="hover:bg-transparent -mb-px">
                      <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Team/Group Name</TableHead>
                      <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">View Group</TableHead>
                      <TableHead className="px-5 py-3.5 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Group Leader</TableHead>
                      <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Members Joined</TableHead>
                      <TableHead className="px-5 py-3.5 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Created At</TableHead>
                      <TableHead className="px-5 py-3.5 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-slate-50 bg-white">
                    {loadingGroups && (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-slate-400 py-20">
                          <div className="flex flex-col items-center justify-center space-y-3">
                            <div className="animate-spin rounded-full h-8 w-8 border-2 border-brand-purple border-t-transparent"></div>
                            <span className="text-sm font-medium text-slate-600">Loading groups...</span>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                    {!loadingGroups && groups.map((g) => (
                        <TableRow key={g.id} className="hover:bg-slate-50 transition-colors duration-150">
                          <TableCell className="px-5 py-4 text-sm font-medium text-slate-800">{g.teamName}</TableCell>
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
                          <TableCell className="px-5 py-4 text-right">
                            <div className="flex items-center justify-end gap-3">
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="p-2 rounded-lg text-slate-400 hover:text-brand-purple hover:bg-brand-light transition-all h-8 w-8"
                                      onClick={() => navigate(`/admin/manage-groups/group/${g.id}`)}
                                    >
                                      <Users className="h-4 w-4" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent side="left">View Group Members</TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    {!loadingGroups && (groups.length === 0 || groupsPage >= Math.ceil(groupsTotal / groupsPageSize) || groupsTotal === 0) && (
                      <TableRow className="hover:bg-transparent border-0">
                        <TableCell colSpan={6} className="py-12 text-center border-0">
                          <div className="flex flex-col items-center gap-2">
                            <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100">
                              <Users className="w-5 h-5 text-slate-400" />
                            </div>
                            <p className="text-sm font-semibold text-slate-700">No more groups</p>
                            <p className="text-xs font-medium text-slate-400 border-none m-0 p-0 shadow-none ring-0 outline-none">Showing all {groupsTotal} of {groupsTotal} groups</p>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
              {groupsTotal > 0 && (
                <div className="px-6 border-t border-slate-100 bg-slate-50/30">
                  <Pagination
                    currentPage={groupsPage}
                    totalPages={Math.ceil(groupsTotal / groupsPageSize)}
                    onPageChange={setGroupsPage}
                    totalItems={groupsTotal}
                    pageSize={groupsPageSize}
                    onPageSizeChange={setGroupsPageSize}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </TooltipProvider>
    </>
  );
}
