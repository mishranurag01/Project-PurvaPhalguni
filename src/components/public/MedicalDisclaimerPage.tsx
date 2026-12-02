import React from 'react';
import markdown from '../../content/legal/medical-disclaimer.md?raw';
import MarkdownPolicyPage from './MarkdownPolicyPage';

export default function MedicalDisclaimerPage() {
  return <MarkdownPolicyPage markdown={markdown} title="Medical Disclaimer" contentId="medical-disclaimer-content" />;
}
