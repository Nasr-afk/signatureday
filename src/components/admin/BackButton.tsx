import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface BackButtonProps {
  label?: string;
  className?: string;
  fallbackPath?: string;
}

export const BackButton: React.FC<BackButtonProps> = ({ 
  label = 'Back', 
  className = '',
  fallbackPath = '/admin'
}) => {
  const navigate = useNavigate();

  const handleBack = () => {
    // Equivalent of router.back()
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(fallbackPath);
    }
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleBack}
      className={`-ml-2 h-8 gap-1 text-muted-foreground hover:text-brand-purple transition-colors ${className}`}
    >
      <ArrowLeft className="h-4 w-4" />
      <span className="text-xs font-medium">{label}</span>
    </Button>
  );
};
