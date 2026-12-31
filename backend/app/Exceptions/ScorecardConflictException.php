<?php

namespace App\Exceptions;

use RuntimeException;

/** 試合設定または提出版が変わり、再取得が必要な場合の例外。 */
final class ScorecardConflictException extends RuntimeException
{
}
