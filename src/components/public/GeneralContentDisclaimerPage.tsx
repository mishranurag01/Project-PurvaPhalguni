import React from 'react';
import markdown from '../../content/legal/general-content-policy.md?raw';
import MarkdownPolicyPage from './MarkdownPolicyPage';

export default function GeneralContentDisclaimerPage() {
  return <MarkdownPolicyPage markdown={markdown} title="General Content Disclaimer" contentId="general-content-disclaimer-content" />;
}
