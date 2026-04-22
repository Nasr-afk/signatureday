

import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Award, TrendingUp, Users, Share, Eye, LogOut, RefreshCw, Trash2, AlertTriangle, Copy, Check, Lock, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useCollage, Member } from '@/context/CollageContext'
import { MemberDetailsModal } from '@/components/MemberDetailsModal';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import { LazyImage } from '@/components/LazyImage';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@/components/ui/carousel';
import { userApi } from '@/lib/api';
import UserWalkthrough, { Step } from '@/components/UserWalkthrough';
import { getEffectivePricePerMember } from '@/lib/pricing';

// Background doodle component
const BackgroundDoodle = () => (
  <div className="absolute inset-0 -z-10">
    <div
      className="absolute inset-0 bg-[url('/images/background-doodle-image.png')] bg-repeat opacity-[0.5]"
      style={{ backgroundSize: '400px' }}
    />
    <div className="absolute inset-0 bg-gradient-to-br from-purple-50/50 via-pink-50/50 to-yellow-50/50 backdrop-blur-[1px]" />
  </div>
);

const Dashboard = () => {
  const { user, logout, updateUser, isLoading: isAuthLoading } = useAuth();
  const { getGroup, getAllGroups, isLoading, groups, deleteGroup, updateGroup } = useCollage();
  const navigate = useNavigate();
  const { groupId } = useParams<{ groupId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [group, setGroup] = useState<any>(null);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [loadingGroup, setLoadingGroup] = useState(true);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isCapacityModalOpen, setIsCapacityModalOpen] = useState(false);
  const [newCapacity, setNewCapacity] = useState<number | ''>('');
  const [newTemplate, setNewTemplate] = useState<'square' | 'hexagonal' | ''>('');
  const [isUpdatingCapacity, setIsUpdatingCapacity] = useState(false);
  const [userGroups, setUserGroups] = useState<Array<{ id: string; name: string; yearOfPassing?: string }> | null>(null);
  const [isFinalizingLayout, setIsFinalizingLayout] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<Member | null>(null);
  const [isRemovingMember, setIsRemovingMember] = useState(false);

  const handleFinalizeLayout = async (chosen: 'square' | 'hexagonal') => {
    if (!groupId || group?.layoutMode !== 'voting') return;
    setIsFinalizingLayout(true);
    try {
      await updateGroup(groupId, {
        gridTemplate: chosen,
        layoutMode: chosen
      });
      const refreshed = await getGroup(groupId, true);
      if (refreshed) setGroup(refreshed);
      toast.success(`final layout = ${chosen === 'hexagonal' ? 'Hexagon' : 'Square'}`);
    } catch (e) {
      console.error(e);
      toast.error('Failed to finalize layout');
    } finally {
      setIsFinalizingLayout(false);
    }
  };

  // Maintain a stable reference to the user object for callbacks
  const userRef = React.useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Filter out the leader from the members list
  // The creator/leader should not be counted as a joiner/member
  // MOVED: Must be at top level before any early returns to avoid "Rendered more hooks" error
  const filteredMembers = React.useMemo(() => {
    if (!group?.members) return [];
    if (!group?.leaderId) return group.members;

    return group.members.filter((member: Member) => member.id !== group.leaderId);
  }, [group?.members, group?.leaderId]);

  const isRecentUser = React.useMemo(() => {
    if (!user?.createdAt) return false;
    const OneDay = 24 * 60 * 60 * 1000;
    return (new Date().getTime() - new Date(user.createdAt).getTime()) < OneDay;
  }, [user?.createdAt]);

  // NOTE: For /dashboard/:groupId we no longer auto-redirect to a
  // "default" group; the URL is considered the source of truth.
  // The legacy /dashboard route without :groupId is rare; if needed,
  // we can add a separate redirect there.

  // Load all groups owned by the current user so they can switch between them
  useEffect(() => {
    const loadUserGroups = async () => {
      if (!user?.id) {
        setUserGroups([]);
        return;
      }
      try {
        const res = await userApi.getUserGroups(user.id);
        setUserGroups(res.items || []);
      } catch (err) {
        console.warn('[Dashboard] Failed to load user groups for switcher:', err);
        setUserGroups([]);
      }
    };
    loadUserGroups();
  }, [user?.id]);

  // DASHBOARD WALKTHROUGH IMPLEMENTATION
  const tourStorageKey = user?.id ? `dashboard_tour_completed_${user.id}` : 'dashboard_tour_anonymous';
  const [showTour, setShowTour] = useState(false);
  const tourInitialized = React.useRef(false);

  // Determine if tour should start - run once when data is ready
  // NOTE: Uses backend-synced user.guidesSeen.dashboard flag, NOT sessionStorage
  // This ensures the tour runs only once per account, across all devices/tabs
  const startTourIfEligible = React.useCallback(() => {
    if (tourInitialized.current || !user?.id || !userGroups) return;

    // Check if user has seen the dashboard tour (synced from backend)
    const hasSeenTour = user.guidesSeen?.dashboard;
    // Check local storage as a fallback (for immediate persistence before backend sync)
    const hasSeenTourLocal = localStorage.getItem(tourStorageKey) === 'true';
    // Session flag set by CreateGroup (for immediate first-time experience)
    const sessionTrigger = sessionStorage.getItem('showDashboardTour') === 'true';

    console.log('>>> [Dashboard] Tour Eligibility Check:', {
      hasSeenTour,
      hasSeenTourLocal,
      sessionTrigger,
      hasGroups: userGroups.length > 0
    });

    // Clear session flag if it exists (we've processed it)
    if (sessionTrigger) {
      sessionStorage.removeItem('showDashboardTour');
    }

    // Show tour if:
    // 1. User has NOT seen the tour (backend flag)
    // 2. User has NOT seen the tour (local fallback)
    // 3. User has at least one group
    if (!hasSeenTour && !hasSeenTourLocal && userGroups.length > 0) {
      console.log('>>> [Dashboard] STARTING TOUR');
      setShowTour(true);
    }

    tourInitialized.current = true;
  }, [user?.id, userGroups, user?.guidesSeen?.dashboard, tourStorageKey]);

  // Handle modal interactions to trigger tour
  const handleShareModalClose = React.useCallback(() => {
    setIsShareModalOpen(false);
    // Trigger tour check AFTER modal closes
    startTourIfEligible();
  }, [startTourIfEligible]);

  const handleTourFinish = React.useCallback(async () => {
    // 1. Immediate Persistence
    localStorage.setItem(tourStorageKey, 'true');
    setShowTour(false);

    // 2. Persist to Backend (Background)
    const currentUser = userRef.current;
    if (currentUser) {
      try {
        await updateUser({
          guidesSeen: {
            ...currentUser.guidesSeen,
            dashboard: true,
            editor: currentUser.guidesSeen?.editor || false
          }
        });
      } catch (e) {
        console.error('Failed to persist tour status', e);
      }
    }
  }, [tourStorageKey, updateUser]);

  // Memoize steps to prevent prop-change triggers in UserWalkthrough which cause restarts
  const TOUR_STEPS: Step[] = React.useMemo(() => [
    {
      targetId: "guide-invite-members",
      title: "Invite Your Friends",
      description: "Share your group link with friends! They can join and upload their photos to complete the collage."
    },
    {
      targetId: "guide-preview-order",
      title: "Preview & Order",
      description: "Ready to see your T-shirt design? Click here to preview the final collage and place your order!"
    },
    {
      targetId: "guide-create-group-btn",
      title: "Create Another Group",
      description: "Want to create a new squad? Click here to start a fresh group for a different batch or occasion."
    },
    {
      targetId: "guide-delete-group",
      title: "Delete This Group",
      description: "Need to remove this group? Click the delete button. Don't worry, we'll ask for confirmation first!"
    },


  ], []);

  // Scroll lock removed to allow full page scrolling as per request
  useEffect(() => {
    // Scroll lock logic was here, now disabled.
  }, []);

  // Update group data whenever groupId changes
  useEffect(() => {
    const fetchGroup = async (bg = false) => {
      if (!groupId) {
        setLoadingGroup(false);
        return undefined;
      }

      try {
        if (!bg) setLoadingGroup(true);
        const fetchedGroup = await getGroup(groupId, bg); // Pass bg flag to getGroup if supported, or just used for local loading state
        console.log('Dashboard fetch - bg:', bg);

        if (fetchedGroup) {
          setGroup(fetchedGroup);
          return fetchedGroup;
        } else {
          console.log('No group found for groupId:', groupId);
          if (!bg) toast.error('Group not found');
          return undefined;
        }
      } catch (error) {
        console.error('Error fetching group:', error);
        if (!bg) toast.error('Failed to load group');
        return undefined;
      } finally {
        if (!bg) setLoadingGroup(false);
      }
    };

    let intervalId: number | undefined;

    const init = async () => {
      const initialGroup = await fetchGroup();

      // If group is missing (404) or failed to load, do not start polling;
      // the user can navigate away or see the empty state, but we avoid
      // hammering the API with repeated requests for a deleted group.
      if (!initialGroup) {
        return;
      }

      // Set up polling every 5 seconds for real-time updates
      let pollCount = 0;
      intervalId = window.setInterval(() => {
        if (!groupId) return;

        const shouldForceRefresh = pollCount % 4 === 0;
        if (shouldForceRefresh) {
          console.log('Polling with force refresh');
          getGroup(groupId, true)
            .then(fetchedGroup => {
              if (fetchedGroup) {
                setGroup(fetchedGroup);
              }
            })
            .catch(error => {
              console.error('Error in polling force refresh:', error);
            });
        } else {
          fetchGroup(true);
        }
        pollCount++;
      }, 5000);
    };

    init();

    // Clean up interval on unmount or when groupId changes
    return () => {
      if (intervalId !== undefined) {
        clearInterval(intervalId);
      }
    };
  }, [groupId, getGroup, navigate, user?.groupId]);

  // Open the share modal only once when user first comes from GridBoard (after creating group)
  useEffect(() => {
    if (isAuthLoading || !userGroups || !groupId) return;

    // Check if user is coming from group creation (sessionStorage flag)
    const showShareModalFlag = sessionStorage.getItem('showShareModal');

    // Check if user has already seen the modal for this group (localStorage per group)
    const shareModalSeenKey = `shareModalSeen_${groupId}`;
    const hasSeenModal = localStorage.getItem(shareModalSeenKey) === 'true';

    // Only show modal if:
    // 1. User is coming from group creation (showShareModal flag exists)
    // 2. User hasn't seen the modal for this group yet
    if (showShareModalFlag === 'true' && !hasSeenModal) {
      setIsShareModalOpen(true);
      // Mark as seen for this group
      localStorage.setItem(shareModalSeenKey, 'true');
      // Clear the session flag
      sessionStorage.removeItem('showShareModal');
    }
  }, [isAuthLoading, userGroups, groupId]);

  // Refresh data when user returns to the tab
  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (!document.hidden && groupId) {
        console.log('Tab became visible, refreshing group data');
        try {
          const fetchedGroup = await getGroup(groupId, true); // Force refresh
          if (fetchedGroup) {
            setGroup(fetchedGroup);
          }
        } catch (error) {
          console.error('Error refreshing group on visibility change:', error);
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [groupId, getGroup]);

  // Role-based access: only authenticated leaders can access dashboard; block tab used for member join
  useEffect(() => {
    if (!isAuthLoading && !user) {
      navigate('/auth', { replace: true });
      return;
    }
    if (isAuthLoading || isLoading || loadingGroup || !group || !user) return;

    try {
      if (sessionStorage.getItem('joinAsMember')) {
        navigate(`/success?groupId=${group.id || groupId}`, { replace: true });
        return;
      }
    } catch {
      // ignore
    }

    const currentUserId = String(user.id);
    const groupLeaderId = String(group.leaderId || group.createdByUserId || '');

    if (currentUserId !== groupLeaderId) {
      console.warn(`[Dashboard] Access Denied. User ${currentUserId} is not leader ${groupLeaderId}. Redirecting to Success.`);
      navigate(`/success?groupId=${group.id || groupId}`, { replace: true });
    }
  }, [isAuthLoading, isLoading, loadingGroup, group, user, navigate, groupId]);

  // Define Walkthrough Element once with a stable reference (Memoized)
  // It only depends on strictly necessary IDs and the start-toggle state.
  const walkthroughElement = React.useMemo(() => (
    <UserWalkthrough
      steps={TOUR_STEPS}
      onFinish={handleTourFinish}
      onCancel={handleTourFinish}
      forceStart={false}
      storageKey={tourStorageKey}
      run={showTour}
    />
  ), [TOUR_STEPS, handleTourFinish, tourStorageKey, showTour]);

  // Root Guard: Strict requirement from User - don't render or process until user.id is exactly known
  if (!user?.id) return null;


  // Show loading state while context is initializing or group is loading
  if (isAuthLoading || isLoading || loadingGroup) {
    return (
      <div className="min-h-screen bg-gray-50 relative flex flex-col">
        {walkthroughElement}
        <div className="flex-1 bg-gradient-to-br from-purple-50 via-pink-50 to-yellow-50 flex items-center justify-center p-4">
          <Card className="w-full max-w-md text-center">
            <CardContent className="pt-6">
              <h1 className="text-2xl font-bold text-gray-900 mb-4">Loading...</h1>
              <p className="text-gray-600">{loadingGroup ? "Loading group data..." : "Initializing application..."}</p>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  type GridTemplateOnly = 'square' | 'hexagonal';
  const getWinningTemplate = (votes: { square?: number; hexagonal?: number } | undefined): GridTemplateOnly | null => {
    if (!votes) return null;
    const square = votes.square ?? 0;
    const hexagonal = votes.hexagonal ?? 0;
    if (square > hexagonal) return 'square';
    if (hexagonal > square) return 'hexagonal';
    return null; // tie or no votes
  };

  const handleShare = () => {
    if (group) {
      const shareLink = `${window.location.origin}/join/${group.id}`;
      navigator.clipboard.writeText(shareLink);
      toast.success('Share link copied to clipboard!');
    }
  };

  const handleShareModalCancel = () => {
    handleShareModalClose();
  };

  const handleShareModalOpenChange = (open: boolean) => {
    if (!open) {
      handleShareModalClose();
    } else {
      setIsShareModalOpen(true);
    }
  };

  const openShare = (url: string) => {
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };


  const handleMemberClick = (member: Member) => {
    setSelectedMember(member);
    setIsModalOpen(true);
  };

  const handleRefresh = async () => {
    if (!groupId) return;

    setIsRefreshing(true);
    try {
      const fetchedGroup = await getGroup(groupId, true); // Force refresh
      console.log('Manual refresh - fetchedGroup:', fetchedGroup);
      console.log('Manual refresh - fetchedGroup.members:', fetchedGroup?.members);
      console.log('Manual refresh - fetchedGroup.members.length:', fetchedGroup?.members?.length);
      if (fetchedGroup) {
        setGroup(fetchedGroup);
        toast.success('Group data refreshed!');
      }
    } catch (error) {
      console.error('Error refreshing group:', error);
      toast.error('Failed to refresh group data');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!groupId) return;

    setIsDeleting(true);
    console.log('Starting group deletion for:', groupId);

    try {
      // 1. Delete the group via Context
      console.log('Calling deleteGroup...');
      await deleteGroup(groupId);
      console.log('Group deleted successfully via API');

      // 2. Fetch remaining user groups
      let nextPath: string | null = null;

      if (user?.id) {
        try {
          const res = await userApi.getUserGroups(user.id);
          const remainingGroups = (res.items || []) as Array<{ id: string; name: string; yearOfPassing?: string }>;
          // Filter out the deleted group and update local state for switcher/dropdowns
          const validGroups = remainingGroups.filter((g) => String(g.id) !== String(groupId));
          console.log('Remaining groups:', validGroups);

          setUserGroups(validGroups);

          if (validGroups.length > 0) {
            // More groups remain – go to the next group's dashboard
            nextPath = `/dashboard/${validGroups[0].id}`;
          } else {
            // This was the only group – send leader to Editor landing
            nextPath = '/editor';
          }
        } catch (err) {
          console.warn('Failed to fetch remaining groups', err);
          // Fallback: at least ensure local userGroups state drops the deleted group
          setUserGroups((prev) =>
            prev ? prev.filter((g) => String(g.id) !== String(groupId)) : prev
          );
        }
      }

      // 3. Update user context
      if (user?.groupId === groupId) {
        try {
          await updateUser({
            groupId: null as any
          });
        } catch (e) {
          console.warn('Failed to update user context:', e);
        }
      }

      toast.success('Group deleted successfully');
      // Close the confirm dialog once deletion succeeds
      setIsDeleteModalOpen(false);

      // Remove from localStorage if it matches
      const lastActive = localStorage.getItem('lastActiveGroupId');
      if (lastActive === groupId) {
        localStorage.removeItem('lastActiveGroupId');
      }

      // 4. Navigate based on remaining groups:
      // - If we have another group, go to its dashboard.
      // - If this was the only group, go to the Editor landing page.
      if (nextPath) {
        console.log('Navigating after delete to:', nextPath);
        navigate(nextPath, { replace: true });
      }

    } catch (error) {
      console.error('Error deleting group:', error);
      toast.error('Failed to delete group. Please try again.');
    } finally {
      // Always clear deleting state so the button doesn't get stuck
      setIsDeleting(false);
    }
  };

  const handleCopyLink = () => {
    if (group) {
      const link = `${window.location.origin}/join/${group.id}`;
      navigator.clipboard.writeText(link);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
      toast.success('Link copied to clipboard!');
    }
  };

  const handleConfirmRemoveMember = async () => {
    if (!groupId || !group || !memberToRemove) return;
    setIsRemovingMember(true);
    try {
      const newMembers = group.members.filter(
        (m: Member) => m.memberRollNumber !== memberToRemove.memberRollNumber
      );
      const currentVotes = group.votes || { square: 0, hexagonal: 0, any: 0 };
      const newVotes = { ...currentVotes } as Record<string, number>;
      const voteKey = memberToRemove.vote || 'square';
      if (typeof newVotes[voteKey] === 'number' && newVotes[voteKey] > 0) {
        newVotes[voteKey] = newVotes[voteKey] - 1;
      }
      await updateGroup(groupId, {
        members: newMembers.map((m: any) => ({
          ...m,
          joinedAt: m.joinedAt instanceof Date ? m.joinedAt.toISOString() : m.joinedAt
        })),
        votes: newVotes
      });
      const refreshed = await getGroup(groupId, true);
      if (refreshed) setGroup(refreshed);
      toast.success(`${memberToRemove.name} has been removed from the group.`);
      setMemberToRemove(null);
    } catch (e) {
      console.error(e);
      toast.error('Failed to remove member. Please try again.');
    } finally {
      setIsRemovingMember(false);
    }
  };

  const handleOpenCapacityModal = () => {
    if (!group) return;
    setNewCapacity(Math.max(group.totalMembers + 1, group.members.length + 1));
    setNewTemplate(group.gridTemplate);
    setIsCapacityModalOpen(true);
  };

  const handleUpdateCapacity = async () => {
    if (!group || !groupId) return;
    const capacityValue = typeof newCapacity === 'number' ? newCapacity : parseInt(String(newCapacity), 10);
    // Use filteredMembers.length here as well to respect the logic
    const currentMemberCount = group.members.filter((member: Member) => member.id !== group.leaderId).length;

    if (!capacityValue || capacityValue <= currentMemberCount) {
      toast.error(`Capacity must be greater than current members (${currentMemberCount}).`);
      return;
    }

    setIsUpdatingCapacity(true);
    try {
      await updateGroup(groupId, {
        totalMembers: capacityValue as any,
        gridTemplate: (newTemplate || group.gridTemplate) as any
      });
      const refreshed = await getGroup(groupId, true);
      if (refreshed) setGroup(refreshed);
      toast.success('Group capacity updated');
      setIsCapacityModalOpen(false);
    } catch (e) {
      console.error(e);
      toast.error('Failed to update capacity');
    } finally {
      setIsUpdatingCapacity(false);
    }
  };


  if (!group && !isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 relative flex flex-col">
        {walkthroughElement}
        <div className="flex-1 bg-gray-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="text-center max-w-md bg-white p-8 rounded-2xl shadow-xl">
            <div className="mx-auto w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mb-6">
              <Trash2 className="h-8 w-8 text-purple-600" />
            </div>
            <h2 className="text-2xl font-bold text-gray-900 mb-3">Group Not Found or Deleted</h2>
            <p className="text-gray-600 mb-8 leading-relaxed">
              The group you are looking for does not exist or has been deleted.
              You can select another group from the menu or create a new one.
            </p>
            <Link to="/create-group" className="block w-full">
              <Button className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-lg hover:shadow-xl hover:shadow-purple-200 transition-all duration-200 py-6 text-lg">
                <Plus className="h-5 w-5 mr-2" />
                Create New Group
              </Button>
            </Link>

            {userGroups && userGroups.length > 0 && (
              <div className="mt-6 border-t pt-6">
                <p className="text-sm text-gray-500 mb-4">Or go to your other groups:</p>
                <div className="flex flex-col gap-2">
                  {userGroups.map(g => (
                    <Link key={g.id} to={`/dashboard/${g.id}`}>
                      <Button variant="outline" className="w-full justify-start hover:bg-purple-50 hover:text-purple-700 hover:border-purple-200">
                        <Users className="h-4 w-4 mr-2 text-gray-400" />
                        {g.name}
                      </Button>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Local logic for winning template, now including 'any' in counts but not as a winner itself
  const squareVotes = group?.votes?.square ?? 0;
  const hexVotes = group?.votes?.hexagonal ?? 0;
  const anyVotes = group?.votes?.any ?? 0;
  const totalVotes = squareVotes + hexVotes + anyVotes;

  let winningTemplate = null;
  if (squareVotes > hexVotes) winningTemplate = 'square';
  else if (hexVotes > squareVotes) winningTemplate = 'hexagonal';
  // If tie, remains null. 'any' votes do not win, they just add to the total.

  const completionPercentage = Math.round(((filteredMembers.length || 0) / (group?.totalMembers || 1)) * 100);
  const isVotingMode = group?.layoutMode === 'voting';
  // const isTieOrNone = winningTemplate === null; // No longer needed for visibility logic
  const isLeader = user?.id === group?.leaderId;
  const shareLink = `${window.location.origin}/join/${group.id}`;

  const unpaidMembers = filteredMembers.filter(m => !m.paidDeposit);
  const totalUnpaidAmount = unpaidMembers.length * getEffectivePricePerMember(group);



  return (
    <div className="min-h-screen bg-gray-50 relative flex flex-col">

      {/* Dashboard Walkthrough Component */}
      {/* Uses stable element instance to prevent unmounting/remounting on state changes */}
      {walkthroughElement}

      <BackgroundDoodle />
      {/* Navigation Header */}
      <div className="bg-white/80 backdrop-blur-lg border-b border-gray-200/50 shadow-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-4">
              <Button
                variant="ghost"
                onClick={() => navigate('/')}
                className="flex items-center gap-2 text-gray-700 hover:text-gray-900"
              >
                <Link to="/">← Back</Link>
              </Button>
              <div className="hidden sm:block h-6 w-px bg-gray-200" />
              <div className="hidden sm:flex items-center gap-2">
                <Users className="h-5 w-5 text-purple-600" />
                <span className="font-medium text-gray-900">{group.name}</span>
                <Badge variant="secondary" className="bg-purple-100 text-purple-700">
                  Class of {group.yearOfPassing}
                </Badge>
              </div>
            </div>
            <div className="flex items-center gap-4">

              {userGroups && userGroups.length > 1 && (
                <div className="flex items-center gap-2">
                  <span className="hidden md:inline text-xs text-gray-500">Switch group:</span>
                  <Select
                    value={groupId}
                    onValueChange={(value) => {
                      navigate(`/dashboard/${value}`, { replace: true });
                    }}
                  >
                    <SelectTrigger id="guide-switch-group" className="h-8 w-32 sm:w-48 text-xs border-purple-200 focus:ring-0 focus:ring-offset-0 focus:border-purple-300">
                      <SelectValue placeholder="Select group" />
                    </SelectTrigger>
                    <SelectContent>
                      {userGroups.map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {g.name} {g.yearOfPassing ? `(${g.yearOfPassing})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-purple-50 rounded-full">
                <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                <span className="text-sm text-green-700 font-medium">Live</span>
              </div>
              <div className="hidden sm:block h-6 w-px bg-gray-200" />
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="hidden md:inline text-sm font-medium text-gray-700">Welcome, {user?.name}</span>
                <Link to="/create-group">
                  <Button
                    id="guide-create-group-btn"
                    size="sm"
                    className="flex bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-md hover:shadow-lg hover:shadow-purple-200 transition-all duration-200 sm:mr-2"
                  >
                    <Plus className="h-4 w-4 sm:mr-1.5" />
                    <span className="hidden sm:inline">Create Group</span>
                  </Button>
                </Link>
                <Button
                  id="guide-delete-group"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsDeleteModalOpen(true)}
                  className="text-red-600 border-red-200 hover:bg-red-50 hover:text-red-700"
                  title="Delete Group"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
                <Button variant="outline" size="sm" onClick={handleLogout} className="text-gray-700">
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Urgency Banner */}
      {completionPercentage < 100 && (
        <div className="bg-gradient-to-r from-purple-600 to-pink-600 text-white px-4 py-3">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-lg">🚀</span>
              <div>
                <p className="font-semibold text-sm sm:text-base">
                  Your batch is {completionPercentage}% complete
                </p>
                <p className="text-purple-100 text-xs sm:text-sm">
                  {group.totalMembers - filteredMembers.length} more to join — share your link now to get everyone onboard
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`Hey! Join our batch T-shirt group for ${group.name}. Click here to upload your photo and pick your size: ${window.location.origin}/join/${group.id}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 bg-[#25D366] hover:bg-[#128C7E] text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors shadow"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.438 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>
                Share on WhatsApp
              </a>
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-2 bg-white/20 hover:bg-white/30 text-white text-sm font-semibold px-4 py-2 rounded-xl transition-colors"
              >
                {isCopied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {isCopied ? 'Copied!' : 'Copy Link'}
              </button>
            </div>
          </div>
          <p className="text-center text-purple-200 text-xs mt-2">
            ⚡ Batches fill faster when shared in the first 24 hours
          </p>
        </div>
      )}

      <div className="flex-1 container mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-4 sm:py-2 flex flex-col">
        {/* Header & Progress */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4 shrink-0">

          <div className="lg:col-span-2 h-full">
            <Card className="bg-white/90 backdrop-blur-xl border-white/50 shadow-xl hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 overflow-hidden h-full flex flex-col justify-between group">
              <CardContent className="p-6">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-6">
                  <div className="flex-1">
                    <h1 className="text-2xl sm:text-3xl font-bold bg-gradient-to-r from-purple-600 to-pink-600 text-transparent bg-clip-text mb-1">
                      {group.name}
                    </h1>
                    <p className="text-gray-600 flex items-center gap-2">
                      <Users className="h-4 w-4" />
                      {filteredMembers.length === 0 ? (
                        <span className="text-orange-600 font-medium">No one has joined yet — be the hero, share the link! 😅</span>
                      ) : filteredMembers.length < group.totalMembers ? (
                        <span>Only <strong>{filteredMembers.length}</strong> joined so far — {group.totalMembers - filteredMembers.length} more to go</span>
                      ) : (
                        <span className="text-green-600 font-semibold">🎉 Batch is full! Ready to preview your T-shirt.</span>
                      )}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:flex items-center justify-center sm:justify-start gap-2 sm:gap-3 w-full sm:w-auto">
                    <div id="guide-invite-members">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setIsShareModalOpen(true)}
                        className="text-purple-600 border-purple-200 hover:bg-purple-50 px-2 sm:px-4 text-xs sm:text-sm"
                      >
                        <Share className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2 shrink-0" />
                        <span>Invite Members</span>
                      </Button>
                    </div>
                    <div className="w-full">
                      <Link
                        to={`/editor/${groupId}`}
                        className="w-full"
                        onClick={() => sessionStorage.setItem('showEditorTour', 'true')}
                      >
                        <Button id="guide-preview-order" size="sm" className="w-full bg-purple-600 hover:bg-purple-700 px-2 sm:px-4 text-xs sm:text-sm">
                          <Eye className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2 shrink-0" />
                          <span>Preview & Order</span>
                        </Button>
                      </Link>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-2 rounded-full bg-purple-500" />
                      <span className="text-sm font-medium text-gray-700">Batch Progress</span>
                    </div>
                    <span className="text-sm font-bold text-purple-600">{completionPercentage}% complete</span>
                  </div>
                  <div className="w-full bg-purple-100 rounded-full h-3 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-1000 ease-in-out shadow-[0_0_10px_rgba(168,85,247,0.5)]"
                      style={{ width: `${completionPercentage}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-purple-600 font-medium">{filteredMembers.length} joined</span>
                    <span className="text-gray-400">{group.totalMembers - filteredMembers.length} spots left</span>
                  </div>
                  {/* Individual payment callout */}
                  {/* <div className="mt-2 flex items-center gap-2 bg-green-50 border border-green-200 rounded-xl px-4 py-2.5">
                    <span className="text-green-600 text-base">💸</span>
                    <p className="text-sm text-green-800 font-medium">No need to collect money — everyone pays individually when they join</p>
                  </div> */}
                </div>

              </CardContent>
            </Card>
          </div>

          <div className="h-full">
            <Card className="bg-white/90 backdrop-blur-xl border-white/50 shadow-xl overflow-hidden h-full relative flex flex-col transition-all duration-300 hover:shadow-2xl hover:-translate-y-1">
              {isVotingMode ? (
                <>
                  <CardHeader className="p-6 pb-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <TrendingUp className="h-5 w-5 text-purple-600" />
                        <CardTitle>Vote Distribution</CardTitle>
                      </div>
                      <Badge variant="secondary" className="bg-purple-100 text-purple-700">
                        {totalVotes} total votes
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="p-6 pt-0 space-y-4">
                    {(['square', 'hexagonal', 'any'] as const).map((template) => {
                      const count = template === 'square' ? squareVotes : (template === 'hexagonal' ? hexVotes : anyVotes);
                      const pct = (group?.members?.length ?? 0) > 0 ? Math.round((count / group.members.length) * 100) : 0;
                      let label = 'Square';
                      if (template === 'hexagonal') label = 'Hexagon';
                      if (template === 'any') label = 'Any (Flexible)';

                      return (
                        <div key={template} className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="capitalize font-medium text-gray-700">{label}</span>
                              {winningTemplate === template && (
                                <Badge className="bg-gradient-to-r from-yellow-500 to-yellow-600 text-white">Winner</Badge>
                              )}
                            </div>
                            <span className="text-sm font-medium text-gray-900">{count} votes</span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-purple-100 overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-500"
                              style={{ width: (group?.members?.length ?? 0) > 0 ? `${pct}%` : '0%' }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    {isLeader && (
                      <div className="pt-4 border-t border-gray-100 mt-4">
                        <div className="flex items-center justify-between mb-3">
                          <p className="text-sm font-medium text-gray-900">Finalize Layout</p>
                          <Badge variant="outline" className="text-xs font-normal bg-purple-50 text-purple-700 border-purple-200">Ends Voting</Badge>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleFinalizeLayout('square')}
                            disabled={isFinalizingLayout}
                          >
                            Set Square
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleFinalizeLayout('hexagonal')}
                            disabled={isFinalizingLayout}
                          >
                            Set Hexagon
                          </Button>
                        </div>
                      </div>
                    )}
                  </CardContent>
                </>
              ) : (
                <>
                  <CardHeader className="p-6 pb-4">
                    <div className="flex items-center gap-3">
                      <TrendingUp className="h-5 w-5 text-purple-600" />
                      <CardTitle>Vote Distribution</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="p-6 pt-0">
                    <div className="space-y-2">
                      <Badge variant="secondary" className="bg-yellow-100 text-yellow-700 capitalize">
                        final layout = {group?.layoutMode === 'hexagonal' ? 'Hexagon' : 'Square'}
                      </Badge>
                      <p className="text-sm text-gray-600">Finalized by leader</p>
                    </div>
                  </CardContent>
                </>
              )}
            </Card>
          </div>


        </div>

        {/* Quick Stats - Mobile only: visible below Vote Distribution */}
        <div className="lg:hidden mb-4">
          <Card className="bg-white/90 backdrop-blur-xl border-white/50 shadow-xl hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 overflow-hidden">
            <CardHeader className="p-6 pb-4">
              <div className="flex items-center gap-3">
                <Award className="h-5 w-5 text-yellow-600" />
                <CardTitle>Quick Stats</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="p-6 pt-0">
              <div className="space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-gray-600">Completion</span>
                    <span className="text-sm font-medium text-gray-900">{completionPercentage}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-yellow-100 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-yellow-500 to-yellow-600 rounded-full transition-all duration-500"
                      style={{ width: `${completionPercentage}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-purple-50 rounded-lg text-center">
                    <p className="text-2xl font-bold text-purple-700">{filteredMembers.length}</p>
                    <p className="text-xs text-purple-600">Members</p>
                  </div>
                  <div className="p-3 bg-pink-50 rounded-lg text-center">
                    <p className="text-2xl font-bold text-pink-700">{group.totalMembers - filteredMembers.length}</p>
                    <p className="text-xs text-pink-600">Remaining</p>
                  </div>
                </div>
                <p className="text-[10px] text-gray-400 text-center mt-4">
                  Note: You can increase the group capacity once it reaches the limit.
                </p>
                {filteredMembers.length >= group.totalMembers && (
                  <div className="space-y-2 pt-2">
                    <p className="text-xs text-orange-600 text-center font-medium">Batch is full! Increase the limit to allow more classmates to join.</p>
                    <Button
                      onClick={handleOpenCapacityModal}
                      className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-md"
                    >
                      Increase Capacity
                    </Button>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 flex-1 min-h-0">
          {/* Left Column - Member List */}
          <div className="lg:col-span-2 space-y-4 flex flex-col min-h-0">
            <Card className="bg-white/90 backdrop-blur-xl border-white/50 shadow-xl hover:shadow-2xl transition-all duration-300 overflow-hidden flex flex-col h-[400px]">
              <CardHeader className="p-6 pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <Users className="h-5 w-5 text-purple-600" />
                    <CardTitle>Members</CardTitle>
                  </div>
                  <Badge variant="secondary" className="bg-purple-100 text-purple-700">
                    {filteredMembers.length} of {group.totalMembers}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-0 flex-1 overflow-hidden">
                <div className="divide-y divide-gray-100 h-full overflow-y-auto scroll-smooth custom-scrollbar">
                  {filteredMembers.map((member: Member, index: number) => (
                    <div
                      key={member.memberRollNumber || member.id || index}
                      className="flex items-center h-20 gap-4 p-4 hover:bg-white/80 hover:shadow-md transition-all duration-200 cursor-pointer rounded-xl mx-2 my-1 border border-transparent hover:border-purple-100 group shrink-0"
                      onClick={() => handleMemberClick(member)}
                    >
                      <div className="relative">
                        <div className="w-10 h-10 rounded-full overflow-hidden bg-gradient-to-br from-purple-100 to-pink-100 flex items-center justify-center">
                          {member.photo ? (
                            <LazyImage
                              src={member.photo}
                              alt={member.name}
                              className="w-10 h-10 rounded-full object-cover"
                              onError={() => {
                                console.error(`Failed to load image for ${member.name}`);
                              }}
                            />
                          ) : (
                            <span className="text-sm font-medium text-purple-600">
                              {(member.name || "?").charAt(0).toUpperCase()}
                            </span>
                          )}
                        </div>
                        <div className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full bg-green-100 border-2 border-white flex items-center justify-center">
                          <span className="text-[10px] font-medium text-green-700">#{index + 1}</span>
                        </div>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-gray-900 truncate">{member.name}</p>
                        <p className="text-sm text-gray-500">Roll No. {member.memberRollNumber}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <div className="flex flex-col items-end gap-1">
                          {member.paidDeposit ? (
                            <Badge className="bg-green-100 text-green-700 hover:bg-green-100 border-none">Paid</Badge>
                          ) : (
                            <Badge variant="outline" className="text-orange-600 border-orange-200 bg-orange-50">Unpaid</Badge>
                          )}
                        </div>
                        <div className="hidden sm:flex items-center gap-2">
                          <div className="h-1.5 w-1.5 rounded-full bg-green-500" />
                          <span className="text-xs text-gray-500">Active</span>
                        </div>
                        {isLeader && member.id !== user?.id && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-11 w-11 text-red-500 hover:text-red-700 bg-red-50/50 hover:bg-red-100 shrink-0 border border-red-100 transition-colors"
                            onClick={(e) => {
                              e.stopPropagation();
                              setMemberToRemove(member);
                            }}
                            title="Remove member"
                          >
                            <img src="/icons/user-remove.png" alt="Remove member" className="h-8 w-8" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  {filteredMembers.length === 0 && (
                    <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                      <Users className="h-12 w-12 text-gray-300 mx-auto mb-3" />
                      <p className="text-gray-500 font-medium">No members have joined yet</p>
                      <p className="text-sm text-gray-400 mt-1">Share the group link to invite members</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Vote Distribution */}
            {/* <Card className="relative bg-white/80 backdrop-blur-lg border-none shadow-lg overflow-hidden hidden lg:block">
              <Badge className="absolute px-2 py-1 top-0 right-0 bg-gradient-to-r from-yellow-500 to-yellow-600 text-white">
                coming soon
              </Badge>
              <CardHeader className="p-6 pb-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <TrendingUp className="h-5 w-5 text-purple-600" />
                    <CardTitle>Vote Distribution</CardTitle>
                  </div>

                  <Badge variant="secondary" className="bg-purple-100 text-purple-700">
                    {totalVotes} total votes
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-6 pt-0">
                <div className="space-y-4">
                  {Object.entries(group.votes || {}).map(([template, count]) => (
                    <div key={template} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="capitalize font-medium text-gray-700">{template}</span>
                          {winningTemplate === template && (
                            <Badge className="bg-gradient-to-r from-yellow-500 to-yellow-600 text-white">
                              Winner
                            </Badge>
                          )}
                        </div>
                        <span className="text-sm font-medium text-gray-900">{count as number} votes</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-purple-100 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-purple-500 to-pink-500 rounded-full transition-all duration-500"
                          style={{
                            width: group.members.length > 0
                              ? `${((count as number) / group.members.length) * 100}%`
                              : '0%'
                          }}
                        />
                      </div>
                      <p className="text-xs text-gray-500">
                        {group.members.length > 0
                          ? `${Math.round((count as number / group.members.length) * 100)}% of members voted for this template`
                          : 'Waiting for votes'
                        }
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card> */}
          </div>

          {/* Right Column - Quick Actions */}
          <div className="space-y-4 h-full hidden lg:flex flex-col pr-1">
            {/* Share Group Section Commented Out
            <Card className="bg-white/90 backdrop-blur-xl border-white/50 shadow-xl hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 overflow-hidden">
              <CardHeader className="p-6 pb-4">
                <div className="flex items-center gap-3">
                  <Share className="h-5 w-5 text-purple-600" />
                  <CardTitle>Share Group</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-6 pt-0">
                <div className="space-y-4">
                  <div className="p-3 bg-purple-50 rounded-lg">
                    <p className="text-sm text-purple-900 font-medium mb-2">Invite Link</p>
                    <div className="flex items-center gap-2 bg-white p-2 rounded border border-purple-100">
                      <code className="text-xs flex-1 break-all text-gray-600 font-mono">
                        {window.location.origin}/join/{group.id}
                      </code>
                      <button
                        onClick={handleCopyLink}
                        className="p-1.5 hover:bg-purple-50 rounded-md transition-all duration-200 text-purple-600 hover:text-purple-700 focus:outline-none focus:ring-2 focus:ring-purple-200"
                        title="Copy to clipboard"
                      >
                        {isCopied ? (
                          <Check className="h-4 w-4 text-green-500 animate-in zoom-in spin-in-50 duration-200" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    <Link to={`/editor/${groupId}`} className="w-full">
                      <Button
                        className="w-full bg-pink-600 hover:bg-pink-700 shadow-lg shadow-pink-200 hover:shadow-xl hover:shadow-pink-300 transition-all duration-300 hover:-translate-y-0.5"
                      >
                        <Eye className="h-4 w-4 mr-2" />
                        Preview & Checkout
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
            */}

            <Card className="bg-white/90 backdrop-blur-xl border-white/50 shadow-xl hover:shadow-2xl transition-all duration-300 hover:-translate-y-1 overflow-hidden h-[400px] flex flex-col">
              <CardHeader className="p-6 pb-4">
                <div className="flex items-center gap-3">
                  <Award className="h-5 w-5 text-yellow-600" />
                  <CardTitle>Quick Stats</CardTitle>
                </div>
              </CardHeader>
              <CardContent className="p-6 pt-0">
                <div className="space-y-6">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-sm text-gray-600">Completion</span>
                      <span className="text-sm font-medium text-gray-900">{completionPercentage}%</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-yellow-100 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-yellow-500 to-yellow-600 rounded-full transition-all duration-500"
                        style={{ width: `${completionPercentage}%` }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-3 bg-purple-50 rounded-lg text-center">
                      <p className="text-2xl font-bold text-purple-700">{filteredMembers.length}</p>
                      <p className="text-xs text-purple-600">Members</p>
                    </div>
                    <div className="p-3 bg-pink-50 rounded-lg text-center">
                      <p className="text-2xl font-bold text-pink-700">{group.totalMembers - filteredMembers.length}</p>
                      <p className="text-xs text-pink-600">Remaining</p>
                    </div>
                  </div>
                  <p className="text-[10px] text-gray-400 text-center mt-2 group-hover:text-gray-500 transition-colors">
                    Tip: Group capacity can be increased once the current limit is reached.
                  </p>
                  {filteredMembers.length >= group.totalMembers && (
                    <div className="space-y-2 pt-2">
                      <p className="text-xs text-orange-600 text-center font-medium italic">
                        Batch limit reached! Increase capacity to allow more members.
                      </p>
                      <Button
                        onClick={handleOpenCapacityModal}
                        className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-md hover:shadow-lg transition-all"
                      >
                        Increase Capacity
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div >
        </div >
      </div >



      <Dialog open={isShareModalOpen} onOpenChange={handleShareModalOpenChange}>
        <DialogContent className="w-[95vw] max-w-lg mx-auto bg-white backdrop-blur-lg border-none shadow-xl p-4 sm:p-6 rounded-xl">
          <DialogHeader className="space-y-3 text-center sm:text-left">
            <DialogTitle className="text-xl sm:text-2xl font-bold bg-gradient-to-r from-purple-600 to-pink-600 text-transparent bg-clip-text">
              Share with Your Class
            </DialogTitle>
            <DialogDescription className="text-sm sm:text-base text-gray-600">
              Invite your classmates to join the group and contribute their photos.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 mt-4">
            {/* Invite Link Section */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Share className="h-4 w-4 text-purple-600" />
                <h3 className="text-sm sm:text-base font-medium text-gray-900">Invite Link</h3>
              </div>
              <div className="p-3 sm:p-4 bg-purple-50 rounded-lg space-y-3">
                <div className="relative">
                  <code className="text-xs sm:text-sm bg-white p-2 sm:p-3 rounded block break-all border border-purple-100">
                    {shareLink}
                  </code>
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-transparent to-white pointer-events-none" />
                </div>
                <Button
                  variant="outline"
                  onClick={handleShare}
                  className="w-full bg-white hover:bg-purple-50 border-purple-200 text-purple-700 h-9 sm:h-10 text-sm"
                >
                  <Share className="h-4 w-4 mr-2" /> Copy Link
                </Button>
              </div>
            </div>

            {/* Share Options */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Share className="h-4 w-4 text-purple-600" />
                <h3 className="text-sm sm:text-base font-medium text-gray-900">Share via</h3>
              </div>
              <div className="relative">
                <Carousel className="w-full" opts={{ align: 'start' }}>
                  <CarouselContent className="-ml-2 sm:-ml-4">
                    {[
                      {
                        name: 'WhatsApp',
                        icon: '/icons/whatsapp.svg',
                        bgColor: 'bg-green-50',
                        url: `https://wa.me/?text=${encodeURIComponent(`Join our ${group.name} group! ${shareLink}`)}`
                      },
                      {
                        name: 'Telegram',
                        icon: '/icons/telegram.svg',
                        bgColor: 'bg-blue-50',
                        url: `https://t.me/share/url?url=${encodeURIComponent(shareLink)}&text=${encodeURIComponent(`Join our ${group.name} group!`)}`
                      },
                      {
                        name: 'Email',
                        icon: '/icons/email.svg',
                        bgColor: 'bg-red-50',
                        url: `mailto:?subject=${encodeURIComponent(`${group.name} - Join our group`)}&body=${encodeURIComponent(`Hi!\nJoin our ${group.name} group for ${group.yearOfPassing}: ${shareLink}`)}`
                      },
                      {
                        name: 'Facebook',
                        icon: '/icons/facebook.svg',
                        bgColor: 'bg-blue-50',
                        url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareLink)}`
                      },
                      {
                        name: 'Twitter/X',
                        icon: '/icons/x.svg',
                        bgColor: 'bg-gray-50',
                        url: `https://twitter.com/intent/tweet?text=${encodeURIComponent(`Join our ${group.name} group!`)}&url=${encodeURIComponent(shareLink)}`
                      }
                    ].map((platform, index) => (
                      <CarouselItem key={platform.name} className="pl-2 sm:pl-4 basis-1/3 sm:basis-1/4 md:basis-1/5">
                        <div
                          onClick={() => openShare(platform.url)}
                          className="cursor-pointer p-2 sm:p-4 rounded-lg bg-white/50 backdrop-blur-sm hover:bg-white/70 flex flex-col items-center gap-2 transition-all duration-300 hover:scale-105 group"
                        >
                          <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full ${platform.bgColor} flex items-center justify-center transition-transform group-hover:scale-110`}>
                            <img src={platform.icon} alt={platform.name} className="h-5 w-5 sm:h-6 sm:w-6" />
                          </div>
                          <span className="text-[10px] sm:text-xs font-medium text-gray-700">{platform.name}</span>
                        </div>
                      </CarouselItem>
                    ))}
                  </CarouselContent>
                  <div className="absolute -bottom-6 left-0 right-0 flex justify-center gap-1">
                    <div className="h-1 w-6 sm:w-8 rounded-full bg-purple-200" />
                    <div className="h-1 w-6 sm:w-8 rounded-full bg-purple-100" />
                    <div className="h-1 w-6 sm:w-8 rounded-full bg-purple-100" />
                  </div>
                </Carousel>
              </div>
            </div>
          </div>
          <div className="pt-2 sm:pt-4">
            <Button variant="outline" className="w-full sm:w-auto" onClick={handleShareModalCancel}>
              Cancel
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Group Confirmation Modal */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="w-[95vw] max-w-md mx-auto bg-white backdrop-blur-lg border-none shadow-xl p-4 sm:p-6 rounded-xl">
          <DialogHeader className="space-y-3 text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-red-100 flex items-center justify-center mb-2">
              <AlertTriangle className="h-6 w-6 text-red-600" />
            </div>
            <DialogTitle className="text-xl sm:text-2xl font-bold text-gray-900">
              Delete Group
            </DialogTitle>
            <DialogDescription className="text-sm sm:text-base text-gray-600">
              Are you sure you want to delete <strong>{group?.name}</strong>? This action cannot be undone. All members and their data will be permanently removed.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col sm:flex-row gap-3 mt-6">
            <Button
              variant="outline"
              onClick={() => setIsDeleteModalOpen(false)}
              className="flex-1"
              disabled={isDeleting}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteGroup}
              className="flex-1 bg-red-600 hover:bg-red-700"
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete Group
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Increase Capacity Modal */}
      <Dialog open={isCapacityModalOpen} onOpenChange={setIsCapacityModalOpen}>
        <DialogContent className="w-[95vw] max-w-md mx-auto bg-white backdrop-blur-lg border-none shadow-xl p-4 sm:p-6 rounded-xl">
          <DialogHeader className="space-y-3 text-center">
            <DialogTitle className="text-xl sm:text-2xl font-bold text-gray-900">
              Increase Group Capacity
            </DialogTitle>
            <DialogDescription className="text-sm sm:text-base text-gray-600">
              Allow more members to join and optionally update the grid template.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="capacity">New Total Members</Label>
              <Input
                id="capacity"
                type="number"
                min={group?.members.length ? group.members.length + 1 : 1}
                value={newCapacity}
                onChange={(e) => setNewCapacity(e.target.value === '' ? '' : Number(e.target.value))}
              />
              {group && (
                <p className="text-xs text-gray-500">Current: {group.members.length}/{group.totalMembers}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Grid Template</Label>
              <Select value={newTemplate} onValueChange={(v) => setNewTemplate(v as any)}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a template" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="square">Square</SelectItem>
                  <SelectItem value="hexagonal">Hexagonal</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 mt-6">
            <Button
              variant="outline"
              onClick={() => setIsCapacityModalOpen(false)}
              className="flex-1"
              disabled={isUpdatingCapacity}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUpdateCapacity}
              className="flex-1 bg-purple-600 hover:bg-purple-700"
              disabled={isUpdatingCapacity}
            >
              {isUpdatingCapacity ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                'Update'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Remove member confirmation */}
      <Dialog open={!!memberToRemove} onOpenChange={(open) => !open && setMemberToRemove(null)}>
        <DialogContent className="w-[95vw] max-w-md mx-auto bg-white backdrop-blur-lg border-none shadow-xl p-4 sm:p-6 rounded-xl">
          <DialogHeader className="space-y-3 text-center">
            <DialogTitle className="text-xl sm:text-2xl font-bold text-gray-900">
              Remove member
            </DialogTitle>
            <DialogDescription className="text-sm sm:text-base text-gray-600">
              {memberToRemove
                ? `Remove ${memberToRemove.name} from the group? They can re-join later using the group link.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col sm:flex-row gap-3 mt-6">
            <Button
              variant="outline"
              onClick={() => setMemberToRemove(null)}
              className="flex-1"
              disabled={isRemovingMember}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmRemoveMember}
              className="flex-1 bg-red-600 hover:bg-red-700"
              disabled={isRemovingMember}
            >
              {isRemovingMember ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  Removing...
                </>
              ) : (
                'Remove'
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <MemberDetailsModal
        member={selectedMember}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
      />
    </div>
  );
};

export default Dashboard;