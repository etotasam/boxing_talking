<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Contracts\Auth\MustVerifyEmail;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use App\Models\ProvisionalUser;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;
use App\Models\WinLossPrediction;
use App\Models\Administrator;
use Illuminate\Support\Str;
use \Symfony\Component\HttpFoundation\Response;
use Illuminate\Support\Facades\DB;
use Exception;


class User extends Authenticatable
{
    use HasApiTokens, HasFactory, Notifiable, SerializeDate;

    /**
     * The attributes that are mass assignable.
     *
     * @var array<int, string>
     */
    protected $fillable = [
        'name',
        'email',
        'password',
    ];

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var array<int, string>
     */
    protected $hidden = [
        'scorecards',
        // 'id',
        'email',
        'password',
        'created_at',
        'updated_at'
    ];


    /**
     * The attributes that should be cast.
     *
     * @var array<string, string>
     */
    protected $casts = [
        'created_at' => 'datetime',
    ];

    public function scorecards(): HasMany
    {
        return $this->hasMany(MatchScorecard::class, 'user_id');
    }

    public function prediction()
    {
        return $this->hasMany(WinLossPrediction::class);
    }

    private function administrator()
    {
        return $this->hasOne(Administrator::class);
    }

    public function isAdmin()
    {
        return $this->administrator()->exists();
    }

    public $incrementing = false; // 自動インクリメントを無効化
    protected $keyType = 'string'; // 主キーのデータ型をUUIDに設定
    protected static function booted()
    {
        static::creating(function (User $model) {
            empty($model->id) && $model->id = Str::uuid();
        });
    }

    //?pre_usersから登録される時にidがuuidで作成されたものかを調べる...必要か？
    protected function setIdAttribute($id)
    {
        $uuidPattern = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';

        if (preg_match($uuidPattern, $id)) {
            $this->attributes['id'] = $id;
        } else {
            throw new Exception("invalid id", 500);
        }
    }
}
