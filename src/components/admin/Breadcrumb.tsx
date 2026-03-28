import React from 'react';
import { ChevronRight, Home } from 'lucide-react';
import { Link } from 'react-router-dom';

export interface BreadcrumbItem {
  label: string;
  path?: string;
}

export interface BreadcrumbProps {
  items: BreadcrumbItem[];
  className?: string;
}

export const Breadcrumb: React.FC<BreadcrumbProps> = ({ items, className = '' }) => {
  return (
    <nav className={`flex items-center space-x-1 text-xs text-muted-foreground ${className}`} aria-label="Breadcrumb">
      <Link 
        to="/admin" 
        className="flex items-center hover:text-brand-purple transition-colors"
      >
        <Home className="h-3 w-3" />
      </Link>
      
      {items.map((item, index) => (
        <React.Fragment key={index}>
          <ChevronRight className="h-3 w-3 shrink-0 opacity-50" />
          {item.path ? (
            <Link 
              to={item.path} 
              className="hover:text-brand-purple transition-colors font-medium"
            >
              {item.label}
            </Link>
          ) : (
            <span className="font-semibold text-brand-purple truncate max-w-[150px]">
              {item.label}
            </span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
};
