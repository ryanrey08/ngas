import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ModulePage, moduleMetadata, moduleStaticParams } from "@/components/layout/ModulePage";
import { RecordListView } from "@/features/modules/components/RecordListView";
import { AccountClassesView } from "@/features/coa/components/AccountClassesView";
import { AccountGroupsView } from "@/features/coa/components/AccountGroupsView";
import { AccountTypesView } from "@/features/coa/components/AccountTypesView";
import { ChartOfAccountsView } from "@/features/coa/components/ChartOfAccountsView";
import { CoaHistoryView } from "@/features/coa/components/CoaHistoryView";
import { CoaMappingView } from "@/features/coa/components/CoaMappingView";

const MODULE = "coa";
type Props = { params: Promise<{ tab: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return moduleStaticParams(MODULE);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return moduleMetadata(MODULE, (await params).tab);
}

export default async function Page({ params }: Props) {
  const { tab } = await params;
  const VIEWS: Record<string, ReactNode> = {
    // Every Revised COA tab is served by the eNGAS backend (/chart-of-accounts/*).
    accounts: <ChartOfAccountsView />,
    groups: <AccountGroupsView />,
    classes: <AccountClassesView />,
    types: <AccountTypesView />,
    mapping: <CoaMappingView />,
    history: <CoaHistoryView />,
  };
  return (
    <ModulePage moduleKey={MODULE} tab={tab}>
      {VIEWS[tab] ?? <RecordListView listKey={`${MODULE}/${tab}`} />}
    </ModulePage>
  );
}
