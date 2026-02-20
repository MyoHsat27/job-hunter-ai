import Link from "next/link";
import {
  Zap,
  Search,
  MessageSquare,
  FileText,
  ArrowRight,
  Briefcase,
  Brain,
  Shield,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const features = [
  {
    icon: Search,
    title: "Smart Job Search",
    description:
      "AI-powered hybrid search that understands what you're looking for beyond simple keywords.",
  },
  {
    icon: Brain,
    title: "AI Career Advisor",
    description:
      "Chat with an AI assistant that knows your CV and gives personalized career guidance.",
  },
  {
    icon: FileText,
    title: "CV Analysis",
    description:
      "Upload your CV and get matched with jobs that fit your skills and experience.",
  },
  {
    icon: Shield,
    title: "Privacy First",
    description:
      "Your data stays secure. Explore jobs freely without creating an account.",
  },
];

export default function LandingPage() {
  return (
    <div className="flex flex-col">
      {/* Hero */}
      <section className="mx-auto flex max-w-7xl flex-col items-center px-4 py-20 text-center sm:px-6 sm:py-28 lg:py-36">
        <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
          <Zap className="h-7 w-7 text-primary" />
        </div>
        <h1 className="max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl lg:text-6xl">
          Your AI-Powered
          <br />
          <span className="text-primary">Job Search Companion</span>
        </h1>
        <p className="mt-4 max-w-xl text-lg text-muted-foreground sm:text-xl">
          Search thousands of jobs, get personalized career advice, and find
          your perfect role — all powered by AI.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button size="lg" asChild>
            <Link href="/jobs">
              <Briefcase className="mr-2 h-4 w-4" />
              Browse Jobs
            </Link>
          </Button>
          <Button size="lg" variant="outline" asChild>
            <Link href="/chat">
              <MessageSquare className="mr-2 h-4 w-4" />
              Talk to AI Advisor
            </Link>
          </Button>
        </div>
      </section>

      {/* Features */}
      <section className="border-t bg-muted/30">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
          <div className="text-center">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Everything you need to land your next role
            </h2>
            <p className="mt-2 text-muted-foreground">
              Powerful tools that give you an edge in your job search.
            </p>
          </div>
          <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => (
              <div
                key={feature.title}
                className="rounded-xl border bg-background p-6"
              >
                <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                  <feature.icon className="h-5 w-5 text-primary" />
                </div>
                <h3 className="font-semibold">{feature.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  {feature.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 py-16 text-center sm:px-6 sm:py-24">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Ready to find your next opportunity?
        </h2>
        <p className="mt-2 text-muted-foreground">
          Start searching — no account required.
        </p>
        <Button size="lg" className="mt-6" asChild>
          <Link href="/jobs">
            Get Started
            <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </section>
    </div>
  );
}
