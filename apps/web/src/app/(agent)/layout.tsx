import React from 'react';
import Softphone from '../../components/telephony/Softphone';

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      {children}
      {/* Softphone is always present when agent is logged in */}
      <Softphone />
    </div>
  );
}
