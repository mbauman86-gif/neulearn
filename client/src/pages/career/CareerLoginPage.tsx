import { useState } from "react";
import { Redirect, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { careerRequest, homePath, isFlagOff, type CareerMember } from "./careerApi";
import { CareerFrame, Message, useCareerMember } from "./CareerShell";

export default function CareerLoginPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { data: member, error: sessionError, isLoading } = useCareerMember();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);

  if (isLoading) return <CareerFrame><Message title="Loading..." /></CareerFrame>;
  if (isFlagOff(sessionError)) return <CareerFrame><Message title="Career ladder is not enabled" /></CareerFrame>;
  if (member) return <Redirect to={homePath(member)} />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSending(true);
    setError("");
    try {
      const result = await careerRequest<{ member: CareerMember }>("/login", { email, password });
      queryClient.removeQueries({ queryKey: ["career"] });
      setLocation(homePath(result.member));
    } catch (err) {
      setError((err as Error).message);
      setIsSending(false);
    }
  };

  return (
    <CareerFrame>
      <Card className="mx-auto max-w-md">
        <CardHeader>
          <CardTitle>Career ladder log in</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="career-email">Email</Label>
              <Input
                id="career-email" type="email" autoComplete="username" required className="min-h-11 text-base"
                value={email} onChange={(e) => setEmail(e.target.value)} data-testid="input-career-email"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="career-password">Password</Label>
              <Input
                id="career-password" type="password" autoComplete="current-password" required className="min-h-11 text-base"
                value={password} onChange={(e) => setPassword(e.target.value)} data-testid="input-career-password"
              />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <Button type="submit" className="min-h-11 w-full" disabled={isSending} data-testid="button-career-login">
              {isSending ? "Please wait..." : "Log in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </CareerFrame>
  );
}
