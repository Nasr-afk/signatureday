import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { manageGroupsApi, type ParticipantRow } from '@/services/manageGroupsApi';
import { User, ShieldCheck, Mail, Phone, Hash, Calendar, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import { BackButton } from '@/components/admin/BackButton';
import { Breadcrumb } from '@/components/admin/Breadcrumb';
import { PageHeader } from '@/components/admin/PageHeader';

export default function ManageGroupsGroupMembers() {
  const navigate = useNavigate();
  const { groupId } = useParams<{ groupId: string }>();
  const [group, setGroup] = useState<{
    id: string;
    teamName: string;
    groupCode: string;
    groupLink: string;
    createdAt: string;
    ambassador: { name: string; referralCode: string } | null;
  } | null>(null);
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!groupId) {
      navigate('/admin/manage-groups/direct');
      return;
    }
    const load = async () => {
      try {
        setLoading(true);
        const res = await manageGroupsApi.getGroupWithParticipants(groupId);
        setGroup(res.group);
        setParticipants(res.participants || []);
      } catch (e: unknown) {
        const err = e as { status?: number; message?: string };
        if (err?.status === 401 || err?.status === 403) {
          toast.error('Please sign in as admin');
          navigate('/admin/order');
        } else if (err?.status === 404) {
          toast.error('Group not found');
          navigate('/admin/manage-groups/direct');
        } else {
          toast.error((err?.message as string) || 'Failed to load group');
        }
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [groupId, navigate]);

  if (!groupId) return null;

  return (
    <>
      <div className="space-y-4 mb-6">
        <BackButton fallbackPath="/admin/manage-groups/direct" />
        <Breadcrumb 
          items={[
            { label: 'Manage Groups', path: '/admin/manage-groups/direct' },
            { label: 'Participants' }
          ]} 
        />
        <PageHeader
          title={group?.teamName || "Group Participants"}
          subtitle="Creator and joined members for this group."
          actions={
            <Button 
              variant="outline" 
              onClick={() => navigate(-1)}
              className="border-slate-200 shadow-sm"
            >
              Back
            </Button>
          }
        />
      </div>

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 translate-y-12">
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-brand-purple border-t-transparent"></div>
          <p className="text-slate-500 font-medium mt-4">Loading group details...</p>
        </div>
      ) : group ? (
        <div className="space-y-6">
          <TooltipProvider delayDuration={300}>
            {/* Group Meta Info */}
            <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
              <div className="bg-slate-50/50 px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Group Detail Overview</h2>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] bg-brand-light text-brand-purple px-2 py-0.5 rounded-full font-bold border border-brand-purple/20 uppercase tracking-tighter">
                    {participants.length} Members Joined
                  </span>
                </div>
              </div>
              <div className="p-6">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
                  <div className="space-y-1.5 p-3 rounded-lg bg-slate-50/30 border border-slate-50">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Team Name</span>
                    <p className="font-bold text-slate-900 leading-tight">{group.teamName}</p>
                  </div>
                  
                  <div className="space-y-1.5 p-3 rounded-lg bg-slate-50/30 border border-slate-50">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Group Link</span>
                    <div className="flex items-center gap-2">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <a
                            href={group.groupLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center text-brand-purple hover:text-brand-dark font-mono text-xs bg-brand-light px-2.5 py-1 rounded font-bold transition-all border border-brand-purple/20"
                          >
                            {group.groupCode}
                            <ExternalLink className="h-3 w-3 ml-1.5 opacity-70" />
                          </a>
                        </TooltipTrigger>
                        <TooltipContent>Preview Group in Editor</TooltipContent>
                      </Tooltip>
                    </div>
                  </div>

                  <div className="space-y-1.5 p-3 rounded-lg bg-slate-50/30 border border-slate-50">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Creation Date</span>
                    <p className="text-sm text-slate-700 font-semibold flex items-center">
                      <Calendar className="h-3.5 w-3.5 mr-2 text-slate-400" />
                      {group.createdAt
                        ? format(new Date(group.createdAt), 'MMM dd, yyyy')
                        : '—'}
                    </p>
                  </div>

                  <div className="space-y-1.5 p-3 rounded-lg bg-slate-50/30 border border-slate-50">
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block mb-1">Associated Ambassador</span>
                    <div className="flex flex-col">
                      <p className="text-sm font-bold text-slate-800 flex items-center">
                        <ShieldCheck className="h-3.5 w-3.5 mr-2 text-brand-purple" />
                        {group.ambassador ? group.ambassador.name : <span className="text-slate-400 italic font-normal">No ambassador</span>}
                      </p>
                      {group.ambassador && (
                        <span className="mt-1 text-[10px] bg-slate-200/50 px-2 py-0.5 rounded text-slate-600 font-mono inline-block w-fit">
                          Code: {group.ambassador.referralCode}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Participants Table */}
            <div className="rounded-xl border border-slate-100 bg-white shadow-sm overflow-hidden">
              <div className="bg-slate-50/50 px-6 py-4 border-b border-slate-100">
                <h2 className="text-xs font-bold text-slate-500 uppercase tracking-widest">Joined Participants</h2>
              </div>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-slate-50/30">
                    <TableRow className="hover:bg-transparent border-b border-slate-100">
                      <TableHead className="font-semibold text-slate-900 py-4">Role</TableHead>
                      <TableHead className="font-semibold text-slate-900">Member Name</TableHead>
                      <TableHead className="font-semibold text-slate-900">Contact Details</TableHead>
                      <TableHead className="text-center font-semibold text-slate-900">ID / Roll No</TableHead>
                      <TableHead className="text-right font-semibold text-slate-900 px-6 whitespace-nowrap">Joined Date</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {participants.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="text-center text-slate-400 py-24 italic">
                          No participants have joined this group yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      participants.map((p, idx) => (
                        <TableRow key={`${p.role}-${p.name}-${idx}`} className="hover:bg-slate-50/50 transition-colors border-b border-slate-50 last:border-0">
                          <TableCell className="py-4">
                            <span
                              className={cn(
                                "inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-widest border",
                                p.role === 'CREATOR'
                                  ? 'bg-brand-light text-brand-purple border-brand-purple/20 shadow-sm'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              )}
                            >
                              {p.role === 'CREATOR' ? 'Group Leader' : p.role}
                            </span>
                          </TableCell>
                          <TableCell className="font-bold text-slate-900">
                            <div className="flex items-center">
                              <div className="h-7 w-7 rounded-lg bg-slate-100 flex items-center justify-center mr-3 text-slate-500 text-[10px] font-bold">
                                {p.name.charAt(0)}
                              </div>
                              {p.name}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col space-y-1">
                              {p.email && (
                                <div className="flex items-center text-[11px] text-slate-600 font-medium">
                                  <Mail className="h-3 w-3 mr-2 opacity-40" />
                                  {p.email}
                                </div>
                              )}
                              {p.phone && (
                                <div className="flex items-center text-[11px] text-slate-600 font-medium">
                                  <Phone className="h-3 w-3 mr-2 opacity-40" />
                                  {p.phone}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="text-center font-mono text-[11px] text-slate-500 font-bold bg-slate-50/50">
                             {p.rollNumber || <span className="text-slate-300">—</span>}
                          </TableCell>
                          <TableCell className="text-right px-6 text-xs text-slate-500 whitespace-nowrap font-semibold">
                            {p.joinedAt
                              ? format(new Date(p.joinedAt), 'MMM dd, yyyy h:mm a')
                              : '—'}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </TooltipProvider>
        </div>
      ) : null}
    </>
  );
}
