import { ChevronLeft, ChevronRight } from 'lucide-react';
import { m } from '@/paraglide/messages.js';
import { useSidebar } from '@/components/ui/sidebar';

export function SidebarBoundaryToggle({ variant, collapsible, mobileDrawer = false }: { mobileDrawer?: boolean; variant: 'sidebar' | 'floating' | 'inset'; collapsible: 'offcanvas' | 'icon' }) {
  const { open, isMobile, toggleSidebar } = useSidebar();
  // Mobile uses the top bar SidebarTrigger + native sheet dismissal instead of
  // a floating mid-screen tab that overlaps page content.
  if (isMobile || mobileDrawer) return null;
  const expanded = open;
  const hidden = !expanded && collapsible === 'offcanvas';
  const edge = open
    ? 'var(--sidebar-width)'
    : collapsible === 'icon'
      ? variant === 'sidebar' ? 'var(--sidebar-width-icon)' : 'calc(var(--sidebar-width-icon) + 1rem)'
      : '0px';
  const label = expanded ? m['common.sidebar.collapse']() : m['common.sidebar.expand']();
  return <button type="button" className="app-sidebar-boundary-toggle" data-flush={hidden || undefined} style={{ left: `max(0px, calc(${edge} - 12px))` }} onClick={toggleSidebar} aria-expanded={expanded} aria-label={label} title={label}>
    {expanded ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
  </button>;
}
