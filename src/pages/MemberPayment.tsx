import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { useCollage } from '@/context/CollageContext';
import { paymentsApi } from '@/lib/api';
import { getEffectivePricePerMember } from '@/lib/pricing';

const MemberPayment = () => {
    const { groupId, memberRollNumber } = useParams<{ groupId: string; memberRollNumber: string }>();
    const navigate = useNavigate();
    const { getGroup } = useCollage();
    const [group, setGroup] = useState<any>(null);
    const [member, setMember] = useState<any>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isProcessing, setIsProcessing] = useState(false);
    const [isSuccess, setIsSuccess] = useState(false);

    useEffect(() => {
        const fetchData = async () => {
            if (!groupId || !memberRollNumber) return;
            try {
                const refreshed = await getGroup(groupId, true);
                if (refreshed) {
                    setGroup(refreshed);
                    const m = refreshed.members.find((m: any) => m.memberRollNumber === memberRollNumber);
                    if (m) {
                        setMember(m);
                        if (m.paidDeposit) {
                            setIsSuccess(true);
                        }
                    } else {
                        toast.error('Member not found in this group');
                    }
                } else {
                    toast.error('Group not found');
                }
            } catch (err) {
                console.error(err);
                toast.error('Failed to load payment details');
            } finally {
                setIsLoading(false);
            }
        };
        fetchData();
    }, [groupId, memberRollNumber, getGroup]);

    if (isLoading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50">
                <RefreshCw className="h-8 w-8 text-purple-600 animate-spin" />
            </div>
        );
    }

    if (!group || !member) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
                <Card className="w-full max-w-md text-center">
                    <CardHeader>
                        <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-2" />
                        <CardTitle>Error</CardTitle>
                        <CardDescription>Could not find group or member details.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <Button onClick={() => navigate('/')} className="w-full bg-purple-600">Go Home</Button>
                    </CardContent>
                </Card>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-purple-50 to-pink-50 p-4">
            <Card className="w-full max-w-lg shadow-2xl border-none">
                <CardHeader className="text-center pb-2">
                    <div className="mx-auto w-16 h-16 bg-purple-100 rounded-full flex items-center justify-center mb-4">
                        <CheckCircle2 className="h-8 w-8 text-green-600" />
                    </div>
                    <CardTitle className="text-2xl font-bold bg-gradient-to-r from-purple-600 to-pink-600 text-transparent bg-clip-text">
                        Registration Complete!
                    </CardTitle>
                    <CardDescription className="text-base text-gray-600">
                        Hi {member.name}, you have successfully joined {group.name}.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6 pt-6 text-center">
                    <div className="p-4 bg-gray-50 rounded-xl space-y-3 text-left">
                        <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-500">Group Name</span>
                            <span className="font-semibold text-gray-900">{group.name}</span>
                        </div>
                        <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-500">Member Name</span>
                            <span className="font-semibold text-gray-900">{member.name}</span>
                        </div>
                        <div className="flex justify-between items-center text-sm">
                            <span className="text-gray-500">Roll Number</span>
                            <span className="font-semibold text-gray-900">{member.memberRollNumber}</span>
                        </div>
                    </div>

                    <p className="text-gray-600">
                        Your group leader will finalize the order for the entire class. No further action is required from your side.
                    </p>

                    <Button
                        onClick={() => navigate(`/success?groupId=${groupId}`)}
                        className="w-full bg-gradient-to-r from-purple-600 to-pink-600 text-white h-12 text-lg font-bold shadow-lg hover:shadow-xl transition-all"
                    >
                        Go to Group Page
                    </Button>

                    <p className="text-center text-xs text-gray-400">
                        Signature Day - Class of {group.yearOfPassing}
                    </p>
                </CardContent>
            </Card>
        </div>
    );
};

export default MemberPayment;
