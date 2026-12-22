'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import HrWorkspace from '@/components/hr/HrWorkspace';
import Recruitment from '@/components/hr/people/Recruitment';
import Checklists from '@/components/hr/people/Checklists';
import Conduct from '@/components/hr/people/Conduct';
import Training from '@/components/hr/people/Training';
import Rota from '@/components/hr/people/Rota';
import { isHrSection } from '@/lib/hrNav';

export default function HrSectionPage() {
  const params = useParams();
  const router = useRouter();
  const section = String(params.section || 'employees');

  useEffect(() => {
    if (!isHrSection(section)) {
      router.replace('/hr/employees');
    }
  }, [section, router]);

  if (!isHrSection(section)) {
    return null;
  }
  if (section === 'recruitment') return <Recruitment />;
  if (section === 'onboarding') return <Checklists />;
  if (section === 'conduct') return <Conduct />;
  if (section === 'training') return <Training />;
  if (section === 'rota') return <Rota />;

  return <HrWorkspace section={section} />;
}
