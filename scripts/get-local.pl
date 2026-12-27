#!/usr/bin/perl
# 전북 14개 시군의 지역화폐 가맹점 자료를 내 컴퓨터(국내 인터넷)에서 받는다.
# 맥에 들어 있는 perl 과 curl 만 쓴다. 인증키는 화면에 보이지 않고, 파일에도 저장하지 않는다.
use strict; use warnings; use utf8;
use JSON::PP; use IPC::Open2; use Encode qw(encode_utf8 decode_utf8);
binmode(STDOUT, ':encoding(UTF-8)'); $| = 1;

my @REGIONS = (
  [jeonju => '전주', 110, 111, 113], [iksan => '익산', 140], [gunsan => '군산', 130], [jeongeup => '정읍', 180],
  [namwon => '남원', 190], [gimje => '김제', 210], [wanju => '완주', 710], [jinan => '진안', 720], [muju => '무주', 730],
  [jangsu => '장수', 740], [imsil => '임실', 750], [sunchang => '순창', 770], [gochang => '고창', 790], [buan => '부안', 800],
);
my $API = $ENV{BIBIM_API} || 'https://apis.data.go.kr';
my $OUT = $ENV{BIBIM_OUT} || "$ENV{HOME}/Downloads/local.json";

sub stop { print "\n멈췄어요: $_[0]\n받은 자료는 저장하지 않았습니다. 위 내용을 그대로 복사해 채팅에 붙여 주세요.\n"; exit 1 }

print "공공데이터포털 일반 인증키를 붙여넣고 엔터를 누르세요. (화면에는 보이지 않아요)\n> ";
system('stty -echo 2>/dev/null'); $SIG{INT} = sub { system('stty echo 2>/dev/null'); print "\n"; exit 1 };
my $key = <STDIN>; system('stty echo 2>/dev/null'); print "\n";
$key = '' unless defined $key; $key =~ s/\s+//g; $key =~ s/%([0-9A-Fa-f]{2})/chr hex $1/ge;
stop('인증키가 비어 있어요') if length($key) < 10;
sub enc { my $v = encode_utf8($_[0]); $v =~ s/([^A-Za-z0-9_.~-])/sprintf('%%%02X', ord $1)/ge; $v }
my $secret = enc($key);

my %HINT = (20 => '이 API 의 활용신청이 승인됐는지 확인해 주세요', 22 => '오늘 쓸 수 있는 횟수를 넘었어요', 30 => '인증키가 맞는지 확인해 주세요', 31 => '인증키 사용 기한이 끝났어요');
sub ask {
  my %p = (@_, serviceKey => $key);
  my $url = "$API/B190001/localFranchisesV3/franchiseV3?" . join('&', map { enc($_) . '=' . enc($p{$_}) } sort keys %p);
  my $why = '';
  for my $try (1 .. 4) {
    # 주소에 인증키가 들어 있어 명령줄 대신 표준입력으로 curl 에 넘긴다.
    my $pid = open2(my $r, my $w, 'curl', '-sS', '--max-time', '60', '-K', '-');
    print $w qq(url = "$url"\n); close $w;
    my $raw = do { local $/; <$r> }; $raw = '' unless defined $raw; waitpid $pid, 0;
    my $body = eval { decode_json($raw) };
    return $body if ref $body eq 'HASH' && ref $body->{data} eq 'ARRAY';
    my $t = eval { decode_utf8($raw, 1) }; $t = $raw unless defined $t;
    $t =~ s/\Q$secret\E|\Q$key\E/(키)/g; $t =~ s/<style.*?<\/style>//gs; $t =~ s/\s+/ /g;
    my ($code) = $t =~ /<returnReasonCode>\s*(\d+)/;
    stop("$HINT{$code + 0} (오류 $code)") if $code && $HINT{$code + 0};
    $why = $t eq '' ? '서버에 연결하지 못했어요' : '예상하지 못한 응답: ' . substr($t, 0, 300);
    print "  다시 시도합니다 ($try)\n" if $try < 4; sleep 2 * $try unless $ENV{BIBIM_API};
  }
  stop($why);
}

my (%rows, %seen); my $away = 0; my ($read, $noaddr, $asof, $total) = (0, 0, '', 0);
for my $g (@REGIONS) {
  my ($id, $name, @codes) = @$g; my $city = $name . ($codes[0] < 700 ? '시' : '군'); $rows{$id} = []; print "$name 받는 중";
  # 전북은 2024년에 지역코드가 45 에서 52 로 바뀌어 둘 다 찾는다.
  for my $code (map { ("52$_", "45$_") } @codes) {
    my $got = 0;
    for (my $page = 1; ; $page++) {
      my $b = ask(page => $page, perPage => 1000, returnType => 'JSON', 'cond[usage_rgn_cd::EQ]' => $code);
      my @list = @{ $b->{data} }; my $count = $b->{matchCount} // $b->{totalCount} // 0;
      $got += @list; print '.';
      for my $r (@list) {
        $asof = $r->{crtr_ymd} if ($r->{crtr_ymd} // '') gt $asof;
        next if ($r->{bzmn_stts} // '') ne '' && $r->{bzmn_stts} ne '01'; # 문 닫은 가게는 뺀다.
        my $shop = $r->{frcs_nm} // ''; $shop =~ s/^\s+|\s+$//g;
        # 원본에는 다른 시도 가게나 온라인 업체의 본사 주소도 섞여 있어, 그 시군 주소만 남긴다.
        if (index($r->{frcs_addr} // '', $city) < 0) { $away++; next }
        # 앱에서 비교할 때 쓰는 이름과 도로명, 건물번호만 남긴다.
        my ($road, $no) = ($r->{frcs_addr} // '') =~ /([가-힣0-9]+(?:대로|로|길))\s*([0-9]+(?:-[0-9]+)?)/;
        if ($shop eq '' || !$road) { $noaddr++; next }
        push @{ $rows{$id} }, { name => $shop, addr => "$road $no" } unless $seen{"$id|$shop|$road $no"}++;
      }
      last if $got >= $count;
      stop("$name 자료를 끝까지 받지 못했어요 ($got / $count)") if !@list || $page > 500;
    }
    $read += $got;
  }
  my $n = @{ $rows{$id} }; $total += $n; print " ${n}곳\n";
}
if (!$total) {
  my $b = ask(page => 1, perPage => 1, returnType => 'JSON');
  my $one = decode_utf8(JSON::PP->new->canonical->utf8->encode($b)); $one =~ s/\Q$key\E/(키)/g;
  stop("전북 자료가 0건이에요 (받은 줄 $read). 응답 예: " . substr($one, 0, 900));
}
$asof =~ s/^(\d{4})(\d\d)(\d\d)$/$1-$2-$3/;
if ($asof eq '') { my @t = localtime; $asof = sprintf '%04d-%02d-%02d', $t[5] + 1900, $t[4] + 1, $t[3] }
open my $f, '>:raw', "$OUT.tmp" or stop("파일을 만들지 못했어요: $OUT");
print $f JSON::PP->new->canonical->utf8->encode({ asOf => $asof, regions => join(',', map { $_->[0] } @REGIONS), rows => \%rows }); close $f;
rename "$OUT.tmp", $OUT or stop("파일을 저장하지 못했어요: $OUT");
printf "\n다 받았어요. 전북 %d곳, 기준일 %s, %.1fMB\n저장한 곳: %s\n", $total, $asof, (-s $OUT) / 1048576, $OUT;
print "도로명주소가 없어 뺀 곳: $noaddr\n" if $noaddr;
print "다른 지역 주소라 뺀 곳: $away\n" if $away;
print "이 파일(local.json)을 채팅에 첨부해 주세요.\n";
system('open', '-R', $OUT) if $^O eq 'darwin' && !$ENV{BIBIM_API};
