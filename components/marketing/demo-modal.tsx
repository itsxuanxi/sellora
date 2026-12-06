"use client";

import { RequestDemoForm } from "@/components/marketing/request-demo-form";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * The existing demo request form in a modal. Its own module so the form and
 * dialog are fetched only when someone asks to book.
 */
export default function DemoModal({
  title,
  onClose,
}: {
  title: string;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {/* `mkt` again: the dialog renders outside the marketing wrapper. */}
      <DialogContent
        data-lenis-prevent
        className="mkt max-h-[90svh] overflow-y-auto border-0 bg-transparent p-0 shadow-none sm:max-w-xl"
      >
        <DialogTitle className="sr-only">{title}</DialogTitle>
        <DialogDescription className="sr-only">Request a walkthrough of Selryn.</DialogDescription>
        <RequestDemoForm />
      </DialogContent>
    </Dialog>
  );
}
