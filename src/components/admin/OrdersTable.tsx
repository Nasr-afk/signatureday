
import React, { useState } from 'react';
import { format } from 'date-fns';
import { Eye, Edit3, Download, Check, X, Trash2, ClipboardList } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useAdminOrders } from './AdminOrdersContext';
import { Order } from '@/types/admin';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Pagination } from '@/components/admin/Pagination';
import { ordersApi } from '@/lib/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

const getStatusColor = (status: Order['status']) => {
  switch (status) {
    case 'new': return 'bg-brand-light text-brand-purple border-brand-purple/20';
    case 'in_progress': return 'bg-orange-50 text-brand-orange border-brand-orange/20';
    case 'ready': return 'bg-pink-50 text-brand-pink border-brand-pink/20';
    case 'shipped': return 'bg-slate-100 text-slate-700 border-slate-200';
    default: return 'bg-slate-100 text-slate-700 border-slate-200';
  }
};

export const OrdersTable: React.FC = () => {
  const {
    orders,
    orderCount,
    selectedOrders,
    setSelectedOrders,
    currentPage,
    pageSize,
    setCurrentPage,
    setPageSize,
    updateOrderStatus,
    openOrderTab,
    loading,
    deleteOrder,
    refreshOrders,
  } = useAdminOrders();

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedOrders(orders.map(order => order.id));
    } else {
      setSelectedOrders([]);
    }
  };

  const handleSelectOrder = (orderId: string, checked: boolean) => {
    if (checked) {
      setSelectedOrders([...selectedOrders, orderId]);
    } else {
      setSelectedOrders(selectedOrders.filter(id => id !== orderId));
    }
  };

  const handleStatusChange = (orderId: string, status: Order['status']) => {
    updateOrderStatus(orderId, status);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <TooltipProvider delayDuration={300}>
      <div className="space-y-4">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
          <div className="overflow-x-auto">
            <Table className="min-w-full divide-y divide-slate-100">
              <TableHeader className="bg-slate-50">
                <TableRow className="hover:bg-transparent -mb-px">
                  <TableHead className="w-10 px-3 py-3 text-center">
                    <Checkbox
                      checked={selectedOrders.length === orders.length && orders.length > 0}
                      onCheckedChange={handleSelectAll}
                    />
                  </TableHead>
                  <TableHead className="w-32 px-3 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Order ID</TableHead>
                  <TableHead className="px-3 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Customer</TableHead>
                  <TableHead className="w-24 px-3 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Members</TableHead>
                  <TableHead className="w-32 px-3 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Status</TableHead>
                  <TableHead className="w-24 px-3 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">Payment</TableHead>
                  <TableHead className="w-32 px-3 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Created</TableHead>
                  <TableHead className="w-32 px-3 py-3 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Event Date</TableHead>
                  <TableHead className="w-16 px-3 py-3 text-center text-xs font-semibold text-slate-500 uppercase tracking-wider">View</TableHead>
                  <TableHead className="w-16 px-3 py-3 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Delete</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-slate-50 bg-white">
                {orders.map((order) => (
                    <TableRow key={order.id} className="hover:bg-brand-light transition-colors duration-150">
                      <TableCell className="px-3 py-3 text-center">
                        <Checkbox
                          checked={selectedOrders.includes(order.id)}
                          onCheckedChange={(checked) => handleSelectOrder(order.id, !!checked)}
                        />
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <span className="font-mono text-[11px] bg-brand-light text-brand-purple px-2 py-1.5 rounded-md inline-block break-all max-w-[110px] leading-tight">
                          {order.id}
                        </span>
                      </TableCell>
                      <TableCell className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-brand-light text-brand-purple flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {order.shipping.name[0]?.toUpperCase() || '?'}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-800 truncate">{order.shipping.name}</p>
                            <p className="text-[11px] text-slate-400 mt-0.5 truncate">{order.shipping.email}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-center">
                        <span className="w-7 h-7 mx-auto rounded-full bg-brand-light text-brand-purple text-xs font-bold flex items-center justify-center">
                          {order.members.length}
                        </span>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-center">
                        <Select
                          value={order.status}
                          onValueChange={(value: Order['status']) => handleStatusChange(order.id, value)}
                        >
                          <SelectTrigger className="w-[90px] mx-auto h-7 bg-transparent border-none shadow-none focus:ring-0 p-0 hover:bg-transparent -ml-1">
                            <span className={cn("inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-semibold w-full whitespace-nowrap", getStatusColor(order.status))}>
                              <SelectValue />
                            </span>
                          </SelectTrigger>
                          <SelectContent className="font-medium text-[11px]">
                            <SelectItem value="new">New</SelectItem>
                            <SelectItem value="in_progress">In Progress</SelectItem>
                            <SelectItem value="ready">Ready</SelectItem>
                            <SelectItem value="shipped">Shipped</SelectItem>
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-center">
                        <div className="flex items-center justify-center">
                          {order.paid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-brand-light text-brand-purple whitespace-nowrap">
                              ✓ Paid
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 whitespace-nowrap">
                              Unpaid
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-left text-xs text-slate-500 font-medium whitespace-nowrap">
                        {format(new Date(order.createdAt), 'MMM dd, yy')}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-left text-xs text-slate-500 font-medium whitespace-nowrap">
                        {order.eventDate ? format(new Date(order.eventDate), 'MMM dd, yy') : '—'}
                      </TableCell>
                      <TableCell className="px-3 py-3 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-brand-purple hover:bg-brand-light transition-all h-7 w-7"
                          onClick={() => openOrderTab(order.id)}
                          title="View order details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                      <TableCell className="px-3 py-3 text-right">
                        <div className="flex items-center justify-end">
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-all h-7 w-7"
                                title="Delete order"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="rounded-2xl border-none shadow-2xl">
                              <AlertDialogHeader>
                                <AlertDialogTitle className="text-xl font-bold text-slate-900">Confirm Deletion</AlertDialogTitle>
                                <AlertDialogDescription className="text-slate-500 font-medium">
                                  Are you sure you want to delete order <span className="font-mono text-indigo-600 font-bold">{order.id}</span>? 
                                  This action is irreversible.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter className="gap-2">
                                <AlertDialogCancel className="rounded-xl font-bold border-slate-200">Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  className="bg-red-600 hover:bg-red-700 text-white rounded-xl font-bold shadow-lg shadow-red-100"
                                  onClick={() => deleteOrder(order.id)}
                                >
                                  Delete Permanently
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                  </TableRow>
                ))}
                {(orders.length === 0 || currentPage >= Math.ceil(orderCount / pageSize) || orderCount === 0) && (
                  <TableRow className="hover:bg-transparent border-0">
                    <TableCell colSpan={9} className="py-12 text-center border-0">
                      <div className="flex flex-col items-center gap-2">
                        <div className="w-10 h-10 rounded-full bg-slate-50 flex items-center justify-center border border-slate-100">
                          <ClipboardList className="w-5 h-5 text-slate-400" />
                        </div>
                        <p className="text-sm font-semibold text-slate-700">No more orders</p>
                        <p className="text-xs font-medium text-slate-400 border-none m-0 p-0 shadow-none ring-0 outline-none">Showing all {orderCount} of {orderCount} orders</p>
                      </div>
                    </TableCell>
                  </TableRow>
                )}
            </TableBody>
          </Table>
          </div>
        </div>

        <Pagination
          currentPage={currentPage}
          pageSize={pageSize}
          totalItems={orderCount}
          totalPages={Math.ceil(orderCount / pageSize)}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
          itemLabel="orders"
        />
      </div>
    </TooltipProvider>
  );
};
