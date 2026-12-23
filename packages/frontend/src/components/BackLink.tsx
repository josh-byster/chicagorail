import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

interface BackLinkProps {
  to?: React.ComponentProps<typeof Link>['to'];
  children?: React.ReactNode;
}

export function BackLink({ to = '/', children = 'Back' }: BackLinkProps) {
  return (
    <Link
      to={to}
      className="-ml-2.5 inline-flex h-8 w-fit items-center gap-1.5 rounded-full px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <ArrowLeft className="size-4" />
      {children}
    </Link>
  );
}
