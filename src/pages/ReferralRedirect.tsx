import { useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';

export default function ReferralRedirect() {
  const { referralCode } = useParams<{ referralCode: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const processedRef = useRef(false);

  useEffect(() => {
    if (!referralCode) {
      navigate('/');
      return;
    }

    if (processedRef.current) return;
    processedRef.current = true;

    const run = async () => {
      try {
        // 1) Validate referral code with backend
        const res = await fetch(`/api/referrals/code/${encodeURIComponent(referralCode)}`);
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ambassadorId) {
          toast.error('Invalid referral code');
          navigate('/');
          return;
        }

        // 2) If logged in, check if user already has a group for this referral
        if (user?.id) {
          try {
            const myGroupRes = await fetch(`/api/referrals/${encodeURIComponent(referralCode)}/my-group`, {
              credentials: 'include',
            });
            const myGroupData = await myGroupRes.json().catch(() => null);
            if (myGroupRes.ok && myGroupData?.group && myGroupData.group.id) {
              toast.success('Welcome back! Opening your existing group.');
              navigate(`/dashboard/${myGroupData.group.id}`);
              return;
            }
          } catch (err) {
            console.warn('Failed to resolve existing referral group for user:', err);
          }
        }

        // 3) Set httpOnly cookie for attribution (credentials so cookie is stored)
        await fetch('/api/referrals/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ referralCode })
        }).catch(() => undefined);

        // 4) Store referral in localStorage so create-group request can send it in body (reliable fallback)
        const { AmbassadorStorageService } = await import('@/lib/ambassadorStorage');
        AmbassadorStorageService.setActiveReferral(referralCode.trim().toUpperCase());

        const name = data?.name || data?.ambassadorName || 'your ambassador';
        toast.success(`Welcome! You're creating a group via ${name}'s referral`);
        navigate('/');
      } catch (err) {
        toast.error('Invalid referral code');
        navigate('/');
      }
    };

    run();
  }, [referralCode, navigate, user?.id]);

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-8">
      <div className="text-center max-w-xs w-full animate-in fade-in zoom-in duration-500">
        <div className="relative h-20 w-20 mx-auto mb-8">
          <div className="absolute inset-0 rounded-full border-4 border-indigo-50 opacity-20"></div>
          <div className="absolute inset-0 rounded-full border-t-4 border-indigo-600 animate-spin"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="h-2 w-2 bg-indigo-600 rounded-full animate-pulse"></div>
          </div>
        </div>
        <h2 className="text-xl font-bold text-slate-900 mb-2 tracking-tight">Securing Referral</h2>
        <p className="text-sm font-medium text-slate-400">Handshaking with ambassador system...</p>
      </div>
    </div>
  );
}
