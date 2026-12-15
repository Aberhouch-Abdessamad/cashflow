<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Raised when a financial rule is violated (overpayment, duplicate processing,
 * inactive account, reversal of a reversed entry, ...). Rendered as 422 by default.
 */
class FinancialOperationException extends RuntimeException
{
    public function __construct(string $message, private array $errors = [], private int $status = 422)
    {
        parent::__construct($message);
    }

    public static function field(string $field, string $message, int $status = 422): self
    {
        return new self($message, [$field => [$message]], $status);
    }

    public function errors(): array
    {
        return $this->errors;
    }

    public function status(): int
    {
        return $this->status;
    }
}
