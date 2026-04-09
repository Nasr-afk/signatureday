
import React from 'react';
import { AdminOrdersProvider } from '@/components/admin/AdminOrdersContext';
import { OrdersTable } from '@/components/admin/OrdersTable';
import { OrderFilters } from '@/components/admin/OrderFilters';
import { OrderTabs } from '@/components/admin/OrderTabs';
import { OrderDetailPanel } from '@/components/admin/OrderDetailPanel';
import { useAdminOrders } from '@/components/admin/AdminOrdersContext';
import { PageHeader } from '@/components/admin/PageHeader';
import { Button } from '@/components/ui/button';
import { RefreshCw } from 'lucide-react';

const AdminOrdersContent: React.FC = () => {
  const { activeTab, refreshOrders, loading } = useAdminOrders();

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Order Management"
        subtitle="Manage and process customer orders"
        className="mb-2"
        actions={
          <Button
            variant="outline"
            size="sm"
            className="gap-2 border-slate-200 shadow-sm bg-white hover:bg-slate-50 text-slate-700 font-medium h-9"
            onClick={refreshOrders}
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
        }
      />

      <div className="mt-1 flex flex-col flex-1 min-h-0">

        {/* Tabs */}
        <div className="shrink-0">
          <OrderTabs />
        </div>

        {/* Main Content - scrollable */}
        <div className="flex-1 min-h-0 overflow-y-auto mt-2 px-1 pb-6">
          {activeTab ? (
            <OrderDetailPanel orderId={activeTab} />
          ) : (
            <div className="space-y-6">
              <OrderFilters />
              <OrdersTable />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const AdminOrders: React.FC = () => {
  return (
    <AdminOrdersProvider>
      <AdminOrdersContent />
    </AdminOrdersProvider>
  );
};

export default AdminOrders;