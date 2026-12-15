<?php

namespace App\Services\Reconciliation;

/** Resolves configured bank-feed providers. Lists none until one is registered in config. */
class BankFeedRegistry
{
    /** @return array<string, array{configured: bool}> */
    public function status(): array
    {
        $out = [];
        foreach ((array) config('flowcash.bank_feeds', []) as $key => $class) {
            try {
                /** @var BankFeedProvider $p */
                $p = app($class);
                $out[$key] = ['configured' => $p->isConfigured()];
            } catch (\Throwable) {
                $out[$key] = ['configured' => false];
            }
        }

        return $out;
    }

    public function get(string $key): BankFeedProvider
    {
        $class = config("flowcash.bank_feeds.{$key}");
        if (! $class) {
            throw new \InvalidArgumentException("Bank feed [{$key}] is not registered.");
        }
        $provider = app($class);
        if (! $provider instanceof BankFeedProvider || ! $provider->isConfigured()) {
            throw new \RuntimeException("Bank feed [{$key}] is not configured.");
        }

        return $provider;
    }
}
