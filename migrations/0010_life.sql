ALTER TABLE signs ADD COLUMN cells TEXT;
ALTER TABLE signs ADD COLUMN born INTEGER;
ALTER TABLE signs ADD COLUMN dies INTEGER;
CREATE INDEX signs_dies ON signs (dies) WHERE dies IS NOT NULL;
UPDATE signs SET cells = '   __________________________________
  yYQOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOQYy
  QQ!ssssssssssssssssssssssssssssss!QQ
  OO!YY33333333333333333333S%%%%%1Y!OO
  UU!1ITTTTTTTTTTTTTTTTTTTTI1111111!UU
  XX!IIIII^ixxi :i>=;;;. ixxi^IIIII!XX
  SS=||||!:3!!3:!GSY1I!,:3!!3:!||||=SS
  SS;!!!!!,!YY! :!!!"^''` !YY!,!!!!!;SS
  SS;;;;;;;;::::::::::::::::;;;;;;;;SS
  YYYYYYYI!!!!!!!!!!!!!!!!!!!!IYYYYYYY
  1111111''jUXXXSSSSSSSSYYYY11l''1111111
  1!1111=!SS1^YYY1''''''''I11I_!Il;+1111!1
  ^!!!!!`!!!!!!!!!!!!!!!!+==;;;`!!!!!^
   _,_;;;;;;;;;;;;;;;;;;;;;;;;__
   YlITTTTTTTTTTTTTTTTTTTTTTTTISSY;.`
   "^^""""""""""""""""""""""""^^''`' WHERE type = 'daily' AND id = 1;
UPDATE signs SET cells = '

               `_____________,
             =y%YYYYYQYYYYYYYSOy>
            iU!!!!!!:X;li|||!!;TQS.
           ]S;!!!!!=:3;|!!!!!!!;!US,
         `JY;!!!==;;,S:!!!!!===;;!X5,
   .;=ilxSS1sssssssssYssssssssssssZS5,
 `yQYSSSSS!1SSSSSS1iI!SSSSSSSSSSSl!!Il.
 :??||!!^;_"!||||||||;|||||!"^;^!!||!!;
 ;jjj!;!!!!!;^IIIIIII;IIII^;!!!!!;!1jjl
 +YYY.!!SISi!,;++++++=!!!;:!|SIS!!.YYYY
     `!!IYT!!`            `!!TYI!!`
      `;=!=;`              `;=!=;`

' WHERE type = 'daily' AND id = 2;
UPDATE signs SET cells = '  _iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii;
  3TZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZTC
  jlOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOlE
  jlUUUUUUUUUUUUU3Tlll"!|!~?XUUUUUUUl1
  1!XXXXXXXXXXXY!!yUUU!YSSSi''I%SXXXX!1
  1!SSSSSY?T!!"."~~~~~;""";,,,,.''"?S!1
  I!SZ!;,.__`.,.;!!!!!!!!!!,`_,..YS%!I
  I!Y1YY>.VI1.==!!!!!!!!!!!,jI3,;;iY!l
  |!11111=!!^i1111111111111i^!!;1111!i
  !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
   ``______________________________``
     !O11XUXXXXXYYYSY1111TTT1Y1l|1;
    `?XlLSSSSST''.i1lyggggggg:11!!1!`
     >Sll%SSI''`>1lyQQQQQQQQQ:Il!!l;
     !Yii1Y1ii11iiiii!!!!!!!=i|=;|^
     :^^^^^^^^^^^^^^^''''''''''''''''''''''''''''' WHERE type = 'daily' AND id = 3;
UPDATE signs SET cells = '              +<=_    _;>!''
   ;iiiii<<<<<<<i1YslZ1>======;;;;;;_
  )OVl!!!!!!!!!!!!!!!!!!!!!!!!1YYYYY1;
  ]U;:iii;syyyyyyyyyyyu:iiiii,;YIis!1=
  ]U; =i><i;ii;ii,  ;ii=i><i; ;11!|i1=
  ]X; ''''''''''''SS{''''`  )SS''''''"~" ;11!!I1;
  )X;       33!     !33=ii%31 ;1!IS;I;
  )X;.;;__;;;;;;;;;;;_    .;;.;1IiiII;
  )S;;ZZ>"!!!!!!!!!!!!;;; :ZZ,:Ii!!!l;
  !S:;ZZ><iiiiiiiii;````` :ZZ,:I!===l;
  !S:;uu=;=============;  :uu::l!+++i;
  !S:;xx==iiiiiii:        :xx::l!!!!|;
  !Y;;xx=;============;   :xx:;i!===!;
  ;Y1iiiiiiii>!!!!!!==========|!!!!!!''
   `''''''''III"'''''''''''''''''''''''''''''''';lll`````
        ^^^.                .^^^' WHERE type = 'daily' AND id = 4;
UPDATE signs SET cells = '            `..i,::!!::,i..`
          !i,::;!;;:'''''';:::_i!
         `.:};;jz^.,,,,,,..!:..
        `_:;;jQ!.,,,,,,,,,,.::_`
       `."!;jQF.,,,,,,,,,,,,.!".`
       .,:;!QQ;,,,,,,,,,,,,,,,:,.
      :<<i=]QQ!,,,,,,,,,,,,,.;i<<:
       .,:;!QQ$,,,,,,,,,,,,,.;:,.
       `.;i;YQQy;.,,,,,,,,.,;i;.`
        `'':;;?QQQyi_,...;i<;;:''`
         `.:i;^?XQQQQQQV?^;i,.`
          =|''::;>;"!!";<;::''|=
     _.     `..|''::!!::''|..`     _;,
    !II; ;i=.  ````!!````  .=|= :IIl
    "SY'' lS1''      ``      ''YSl .TY!
   ,!!!!:!l|;              ;|||,!!!!;' WHERE type = 'daily' AND id = 5;
UPDATE signs SET cells = '
               IjSjjjjj1!
               I3UUUUUU1!
         ______IY%%%%%%1!______
        )QQQQQCl111IIIl|=3QQQQQ(
       ,XUUUU{;;;;;;;;;;:;]UUUUX,
       jY||||!sssiiiiiisss!||||Y1
      !Yl!!!!!YY1llllll1YY!!!!!IY!
     `!!!!!!!!!!!!!!!!!!!!!!!!!!!!`
     :S%%%YYYYYY11111111111IIIII1I,
    `I!!""""""+++^^^^^^^^^^^^^^^:^l`
  ___!li;_________    _________;iI!___
 !QQQV!OQQQQQQQQQQ!  !QQQV!OQQQQQQQQQQ!
 !XX!^,^)XXXT!YT~Y=  !XX!^,^)XXXT!YT~Y=
 ;%%S1_1S%%%i!1l!1;  ;%%S1_1S%%%i!1l!1;
 `!!!!!!!!!!!!!!!!`  `!!!!!!!!!!!!!!!!`' WHERE type = 'daily' AND id = 6;
UPDATE signs SET cells = '     _;;;i111!l11l; `
   ,l11ZIYXUZ1%UU1I11l=`             =.
  _i1SOG11YS1IYSY1%yXS1!            :j,
,l111YSS1l++^''^!!1Y3Y11l;          ,lX
|1SOS1I!!;iuyyui;!lI1SSS1!         i1(
!11TY%yaYY1yQQy1YYayS3US1l        !lY`
1%SS1I?1QOg/OO\gOQ1?I1111i.      .i1:
1%XS1j13$iQ{vs)QiySjE1SUS1!      !!^
''!II^]OuZY1SSSSZY1jQ1IY%YI''      !^
  ;Y1JyS%2SSjj%25SV31IY!''`       ;
  ;111!1UOVY52YVOUs!111;        ``
  :111!lilI1II1Illl!111:      .iiii,
   !IIi!Il;IIII;II!iII!     `>!YYYY;_
    +||=!|;||||;|!=||=      !GS!!!+l!,
     ''=!;+!;!!;!=;!=''       jG1____!!;
       `'';=;!!;=;''`         ~""""^^''''''' WHERE type = 'daily' AND id = 7;
UPDATE signs SET cells = '                              `___`
                            ;uY?I?Yu;
   ___________________.    ]2;:''`'':;5i
  yQQQQQQQQQQQQQQQQQQQQE  :X;`     `;X;
  QC:iiiiiiiiiiiiiiii,UG  ]1;       ;TL
  QE!1O%%%%%%%%%S33O1;3X  j{:       :]1
  UZ+1YYYYYYYYYYYYYY1;3S  j(`       `)E
  U1;II!ju=;;;,iu1!II;3S  j!         !E
  X1;||!Xjf=||:5uV;||:%S `j!         )Z
  S1:!!!;;;;;;;;;=!!!,%S SZI!=     =jS1!
  S1;;;;;;;;;;;;;;;;;;%1 OZIil     i3S1!
  %Y||1||1I|TT|I%%%%%%%1 OZIil     i3S1!
  Y1==1==li=ii=!Y1!i!IY1 ?Yi;^     ^!Y1;
  11||||||||||111l!S1!11= !`         ;;
  11iiiiiiil111111lii11l|.I!`      `;!
  ''^^^^^^^^^^^^^^^^^^^^``^``"+====+^`' WHERE type = 'daily' AND id = 8;
UPDATE signs SET cells = '
                          ;;  1Z``<i
                        _;1Zss1Z3X1S_.
     `_iiuuuusii_`      3S]S3X1S3S]SUE
   _1XOOOG1UOS%OOXs_    XC]S3S]SXC]S3S
  ;SSS11SSSSSSSSSSSS;   UE]S3S]SUE)S3G
 .YYYIYYIIYYl1YYi1YY1.  QF)SUC]SUE!SjO
 :IIIiIIIIIIIIIIIIIII:  UL!SUE]SQF!X]?
 !YYs<1YYuiia1uiiuYYsi.;ui!|?{!IY!;!iI
  ,,^!^;ijyyus=1yyu>"^  XXYSS1111Y111.
 .!!!!!!!!?Y!!!!!T!!!.  1S!SSS!Y11=1I
 .iiiiiiiiiiiiiiiiiii.  !S{1YY!11I=I!
 .!!!!!!!!!!!!!!!!!!!,  :S1|11=11|!l:
 :IIIIIIIIIIIIIIIIIII;   11;11;II;|i.
  '';;;;;;;;;;;;;;;;;''    !|=!!=!!;==
' WHERE type = 'daily' AND id = 9;
UPDATE signs SET cells = '                  !!"!!====![]s<;
              `;syyQgyys;`  ^^|>Y!=
            _jQQVY5%22YXQQs,    !!^
           iQOYjyQQQQQQyZ?QQi
          ]QV\?YYYYYYYYYY?/XQL
         !UVl!1IjZIS1ISI11!I3U=
        .XU!U!%XXY^^^"YXXS!U!UX.
        )X1jX=%XX!!__!)XXS!X1TX{
        1X!SX=%XX5;II;4XXS!XS!X1
        IS!%S=Y?Y2lSYlX??S!SS!S1
        !S1IS1illillllill|ISI1S!
        ''YY!1YIIYYYYYYYYIIY1!YY''
         ^YYi!YYIY1111YlYY!iYY^
          ''l11<!|llIlll|!>11l''
            ''!I111liil111I!''
                ''''^^^^''''' WHERE type = 'daily' AND id = 10;
UPDATE signs SET cells = '

 ;uySSSSSSSSSSSSSYYYYYY11111111111111i_
:XXXXXXXSl|||!!!!!!!!!!!!!!!!!!1I^1!|11.
:XXS%SXS1 yyyyyyyyyyyyyyyyyyyy I11II111,
:XIiu1!Y1 SV!OQQQQ|5QQVQQQQQXS II!1ui!I,
:S;XQO1)1 Qy1ZYQQQL.""]QQY5%yQ i!1OQX;I,
:S1|IliS1 OOOOOOOO{,''''."YUOOOO |I<!l!iI,
:SSSSSS%1 YSUUUUUX,,:iTYSUV!SY |IIIIIll.
:SSYI1YY1 XS1ZZXXX:,,!S1;=!;SX |Il!!|ll.
:Y!lS1!11 XXXXXXXT,==,IXliiJXX !|=1Si;i.
:Y;XQO1!I SSSSSSZ;;%S;;1SSSSSS !;1OQX;|.
:Y1!|!>1I`^^^^^^^^^^^^^^^^^^^^`!i;!!"=!.
 l1111111111II!!!!!!!!!!!!llll|||!!!!!=
  ''^^^^^^^^^^^^^^^^''''''''''''''''''''''''''''''''''''`
' WHERE type = 'daily' AND id = 11;
UPDATE signs SET cells = '                    SXX1!!:;
             .___.  ;11;``
       .<jygQV??OQQgysi,
     _jOQQQQS:;;;QQQQQQOu_
    iUT""?UUXi;;jUUUT"~YUUi
   )XX;;;;XXXXXXXXXS,;;;XXXi
  .S%SSsl%SSI"!YSSSS1iiZSY1S,
  ;1;!YYYYYY!::IYYYYYYYYY;;1; _isusi_
  `''^^!!!||lIlIIIIIl||!!!^^''_jQQQQY?Xy;
       :Y1111sssss1111Y=   .3U"^3Ui;jUX,
       ;Ill11|!!!I1IlI1!   )SS11STYSSY%{
       ;!i(l|]QjQ;I!il||   l1YYY1!IY1iIl
       !lili!jQjV!illii|     `1111111;
       !!!!!=jQjy!!!!!!|`    .ll! :ll;
 .!    =!!!!;%O%O!!!!!!!..l` .!!: .!!;;;
+""+++++++++++;+;++++++++"^^++++++++++""' WHERE type = 'daily' AND id = 12;
UPDATE signs SET cells = '      iiiii=<iiii<==;;;;;;;.===,
      Q5QQQC3QQUGXSSY1''``!!,SSSSi.
      1;3QQC3QQUGXSSY1   !!,SSS%Y1;
      OjQQOZ3QQUGXSSY1   !!,SSYYYY=
      QQOOU13QQUGXSSY1;;;!!,YYYYY1=
      OOUUUSI111IIIlliiii!!>YYY111=
      UUUUUXXXXXSSSSSSS%YYYY111111=
      UU!;;;;;;;;;;;;;;;;;;;;;;:|1;
      UX!llllllllllllllllllllll!!I;
      XXiQOUUUUUUUUUUUUUUUUUUUQC!I;
      XX|OUUUUUUUUUUUUUUUUUUUUOZ!I;
      SS!USSSSSSSSSSSSSSSSSSSSU1!l;
      SS!SCZZZZZZZZZZZZZZZZZZZS1!l;
      SS!SZ??????????????SSSSSSI!|;
      1;!YYYYYYYYYYYYYYYYYYYYYYl;,;
      !"''""""""""""""""""""""""'''':.' WHERE type = 'daily' AND id = 13;
UPDATE signs SET cells = '                                   ._
    <au  .ius;  .ius;  .ius;  `_iu4Y!
  _yQQD .yS"?Q!.yS"?Q!.U%~T1uaYT";y!
  ''SYQD ]Q''  3G]Q''  ?IijaY?T1)U''  3G
    !QD JQ.  jX|?;saY?T1.  jOJQ.  jO
    !QD ;U=.;1a%YT^;yf;QL`;Qf;QL`;Qf
    !QG_iuSYT^` "SUVI` "SUVI` "SUVI`
       ''^`        :==,
                 ;]YYi;
                 `"11"`
                _=!!i!=_
  :i111111i;   ;!11!''11!=   :i111111i;
  ;11111111;  .=1S1> SS1=.  ;11111111;
  ;IT????TI;  `!I%31 %%l!`  ;IT????TI;
  ;111II111;   ''<!11i1!>''   ;111II111;
  `"!|??|!"`    `'';;;;''`    `"!|??|!"`' WHERE type = 'daily' AND id = 14;
UPDATE signs SET cells = '                  1gg1
              _!i;;UD;;i!,
           `i=Tyyg;==;ju1};i`
          ;Y>i!3QQ!!!=XXZ,;^?;
        `jii!ll!XQE!!]XY:;;,!i1`
        J1UUy1|l!UQ;=SY:;:iyUU11
       !=^!?SUU1!=|==!'';1UUSYI!>!
       3.;;;::"I!i1111i!?liilll=S
       l;!iiiiii;1S,.%1;1111111!l
       3]XXXSYI!:|1YY1|:I?S8QQQFC
       !!|!;=!=iyc;!!''!1!=!=;!?!=
        1;!!=iyQPi|3S:,?X1!=!!=1
        `Y;!yQQC|l!UU;;:TXX1;;Z`
        ..+CYQZ!ll|UU!;;:IS1J=..
      .i111^!=i!!!JUU1::;!+!^111i,
     ;1111;   `"!;>ll<;!"`   ^1111;' WHERE type = 'daily' AND id = 15;
UPDATE signs SET cells = '  _;;;_,   ;uussssssssiiiiiiii;
 )GSY1Ii;  jO''i""i""i";^Y["^^!1
 jGSY1Ii;  jU;|!;!!;!;;;1Y11I11
 jGSY1Ii;  jX1%%11%Z11%111!!!i1
 jGSY1!''`  1XIYY1?Y?1?YT11l||lI
 jGS1|;    1S]yyIjySijyuIIiiiiI
 jGS1!;    1Si1I1iIlIlI|IIIIIll
 jGS1!;    IS]X?;!?I;|?|+!!+++^
 jGS1!;    IYll)SVVVVVVVVVVVVVVVVVVVVV{
 jGSYI;    IY]I`.......................
 jGSY1l!:  `""^)UYYYYYYYYYUXXXXXXXXXXU1
 jGSY1Ii;      )S:;j1,;;;:S1llllllluuS1
 ?GSY1Ii;      !S:!VV:;:::SY1111111Y!YI
 `ITI|i!`  i<, !Y:i%S1i%1;Y11111111111l
      ;!.;>^`` =1iIIIIIIIl11111I111111|
       ''^''     `''''''''''''''''''''''''''''''''''''''''''''`' WHERE type = 'daily' AND id = 16;
UPDATE signs SET cells = '                            ;,
              .:::`   _ii=; 3L
              ;iuu!  =QQQCi!]G     ,_.
     ;`       !SXS^  `YOVll|jV     !''!
     ||      .iI1i   ;ygy1il"    .iI.
   ;<i       ;111XujdSQQQ!=li,   `^^
   ''"`       :IIII"YSjQQQ: ''^=.
             .iii|  ''I222_
             `!!!! .JU1G1Z1i`
      .=,    .!!i!_ZS1ZSlS1TY<`     ;=_
      .=!   .lI!I''^"|!!"!I1|!!;     !.;
     i1;   ,II= .1Yii>   ;!s;     ,I1`
     `''    !Ii   11OV`    ''3Q:     ''`
           :II` ;Y1XG`     UG
           `II; IY|)Q!    ;QL
            !l: |I''`Y!    ''Y''' WHERE type = 'daily' AND id = 17;
UPDATE signs SET cells = '

   `________________________________`
  ;QQSSSSSSSSSSSSSSS3QQOVVVVVVOQQQQQQ;
  jQQ1111111111111111QQCSSSSSS%QQQQQQ1
  3OUXXXXXXXXXXXXXXXXUUUUUUUUUUUOOOOOS
 .U1==;!:!;!;==;!:!;!;==;!:!;!;;3{usi).
 ;U{!!;!;!;;!^!!^="=;==;!;;!:!;;]{l!!!;
 )X;!!;!;!!;!;!!;!;!;!!+!!!!;!;!!1jSS!{
 1S;||;!!;|;|;||!=|:|;|;!|!;|;|:=1;ii;1
 %%;iii;i;i=ii=iii;i;i;i!!ii!!i;;S!YT;1
,%I`''''''`^!i!ii!iii<i!i>iii^''''`''``1!u1iI,
;Yl_____;lllllllllllllllll;______1!II!I;
.!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!.
 !!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!
' WHERE type = 'daily' AND id = 18;
UPDATE signs SET cells = '       ..:;;;:,,,,;;;.
      ;;;;;;;;;;;;;;;.
   .;;;;;;::;;;:;:;:`.,,. ,,,.    .
   `:;```  ;>;, <>;. i>;.`i=;`   .i`
    :!..   1ZI; %1I: S1i,:S1i`  :`l:
    ;= `.` %ZI; X1I,:X1i.!S1| .''  l :
   :.=   .;XSI;;GZI;!X1i_]S1i;`   l `.
  `,.=   !CS3%CS3%CS3%CS3%CS3%    l  .`
  : .= !SX33SX33SX33SX33SX33SX33  i`_iv`
 ixvx1vx111111111111111111111111vvxY11!
 ;I1I1II1I1II1I1II1I1II1I1II1I1II1I1II`
 `!|lliI!lliI!lliI!lliI!lliI!lliI!lli;
  `!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!`
_i;,:;=il!;;;!ll!;;=!li;;;=il!;;;!ll;
^;!?Il!^;!?lI~;;I?l|";!?Il!^;!?lI~;;I?*|
,:,_^++^,,''^+!;,,^;+!:,_^++^,,''^+!;,,^;+' WHERE type = 'daily' AND id = 19;
UPDATE signs SET cells = '              gP?9UYUXSOXg
              QQIQ!!V!YOjQ
           `!i3UUUUUUUUUUXi!`
          `jV~~~~~~~~~~~~~~X5`
          ]S^,.1Yi...,>Y1.,^SL
      ;i,!Y!,,.IY!....!YI,,,!Y!,i;
     `"!!1|__;iiii!__!iiii;,,!I!!^
    ]OOUUX?SSSSSSSS%%YYYYYY11l1YY11!
    13YYS%Y1Yll||ll|!|||ll!IlII1llI!
    11QQ!3QSI!!!{1I)!!!{1I !3QS!QQi!
    I1TT1IT}1!|!!i|!!!!!!!_l!T!|I|!=
   `lIIIIIIIIII!IIIIIIll!!!!!!!!!!+;
   !YYYYYYYTTTT=G%j%CCSU:!!!!!!====;.
     .==!!=.                .==!!=.
     .==!!=.                .==!!=.
      ::;;:                  ::;;:' WHERE type = 'daily' AND id = 20;
UPDATE signs SET cells = '
                  _==_
              `;>!IIII!;_`
           _;lOQQO1!!!IIII=;_
        `iyQQQS7TIZSS1i!!1gQQyi`
        )SZ9Y5yQQyZII11SS1TYY1u{
        ]UUX:"?SV?|ii!I1111iSXX{
        :|YS:!!=:"!II!",%XX[%?I;
        ;ll!:;==;!!;:;;:%%I^i11=
        ''!li=li;;;!;;;;,;!!;11l:
        :!;;;|l!jXu!:=!;!!!:^:;,
        :!!=!1i;1UUS=!!;;;;:;;;,
         `'';!YY1!I?I;!i!;;;::''`
            `^|IlYYIi11i;:''
                ''!11lI!''
                   ``' WHERE type = 'daily' AND id = 21;
UPDATE signs SET cells = '     iyyyyyyyyyyyyyyyyyyyyyyyyyyyyi
     UQ~~~~~~~~~~~~~~~~~~~~~~~~~~QG
     3O:YU!;..........=ici:!!!!!;OX
     3U:I1!!G%G%3%3S%QQQQQC!!!!!;US
     3U:YV!!G%%%%%!!!!!!!?!;;!;!;XS
     %X:l1!!OSSSSS<llssllss%%SS;;XS
     YS:TY!!OXXXXX3EljQ1lUQllQQ!;SZ
     1S:1y!!TTTTTT3ZT3QTTUQTTQQ!;S1
     1Y:IT!!!!!!!!?SYSSYYSSYYSS!;Y1
     1Y;uuuu1aaaaaaaaaaaaaaa1III=Y1
     I1iiiiiillllllllllllllllIIIi1I
     !IIIIIIIIII11111111IIIIIIIIII!
              :llllllllll;
    ==============================<=
   !I!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!I!
  :;:;:;:;:;::::;:;:;:;::::;:;:;:;:;;:' WHERE type = 'daily' AND id = 22;
UPDATE signs SET cells = ' is;=;__.,:i=;;<s;,.ii,,,ii;;___===i;,,
 3Ql!!UX::!g1!!jQ1!!3U=:;yS;^IQC!!]O{::
 UQl.!QD,.=Q1;:jQ1:;3Q=.;OG;.lQC;;]Q{.,
 3UIIiSS:;!Yl||jX1IlYS=;;YY!|IXEI1]Y{;;
 SUIIiS%:;!ZIi|j31IlZ%=;;ZZ!|]X2I1I%{;;
.YS11lYY!!iY1llJS111YYi!iYYilIS111IYl!!,
 ``````````````````````````````````````
   ;UUUUUUUXXXSSSSSSSSSSSSSYYYYY1111;
   ;%%%%ZZZ1111IIIIIIIllllIIIIIlllll;
   !U[''^"!"''''%!::::::::::=1'''';!;''''!1;
   !X{.iZS1! 1lQVVVVVVVVQi1 !jjji,;I;
   !S!:IZUY|`1IQ99999999QiI`|Y91l:;l;
   +S! ''+=;` 1lQSSSS3XXXQil `;=='' ;l:
   ;SY11111111|YYYYYYYYYY!Iiiiiii|||:
   ;Y1lIIiII|ll!ll!|i!|i!!!!!!!!!!!!,
   `''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''`' WHERE type = 'daily' AND id = 23;
UPDATE signs SET cells = '   ]YY:;;;.YY{   ;|SS|;   ]YY,;;;;YY{
     :;;;;;,     =;==;;     ,;;;;;;
     ,;;;;;;,   .;Iyg1!`   ;;;;;;;:
     .;;;;;;;,  ;;jgQUi.  ;;;;;;;;,
     `;;;;;;;;: =!IY1Iiy,;;;;;;;;;.
     `;;;;;;;;;:;l!1Ii!~!i;;;;;;;;`
      :;;;;;;;;;;jQQQQXs;!L;;;;;;;
      :;;;;;;;:iUTJOOU:I91L;;;;;;;
      ,;;;;;;;:UE:jUUU;!!!L;;;;;;:
      .;;;;;;;;=YS2XYS1;!!L;;;;;;,
      .;;;;;;:=!;S1S11Si;!L;;;;;;.
      `;;;;;;:!:1S1S1S1S;!L;;;;;;`
       ;;;;;;;;;Y11Y1YIYl;L;;;;;;
       :;;;::=,I1I11I1I11=L;;;;;;
      _!iiilIl:|!!|!!|!!11S1llii!_
:=; !i!"==!!i!!;=;!ii!;=;!!i!!=="!i! ;=:' WHERE type = 'daily' AND id = 24;
UPDATE signs SET cells = '                   <uuuuuuuuuuuuuuuuuu>
                   jU"^^^^^~II~^^^^^"UE
                   jS    iI%IIC?i    3Z
                   1S   ]}i1I1JlIL   S1
 _!iiiiiiiiiiii>_  1S   3!I11111!S   %1
:XXXXXXXXXXXXXXXU{ I1   )1|ZTTY|1{   11
;YY1''''''''''''''''''''!YYl I1    "l3j1CI"    1l
`''''^;;;;;;;;;;;'''''' |1;;;;;;;!!;;;;;;;1i
  `3U53Y1S11S1Y,   ;|||||I111111I|||||;
  ]XX11ZIT1IT11l        :!!!!!!!!:
 :XSS]VI]Vl]Vi11=  .__________________.
 1SSS1S11jIIjlIIl. ;l!1SISl!1SISl!I!^!;
 YSS%ITIITI|TiIll. .;;;:;:;;;;;:;;;;:;.
 1%YY]X|]X!]X!li|.         _J^
 1Y111IIllliii|!!Is;_` _;iz!`
 `''''''''''''''''''''''''''''`  ''~!!~^`' WHERE type = 'daily' AND id = 25;
UPDATE signs SET cells = '          `,,,,,,,,,.
         ,E!!!!!!!!!];
         ]QQQQQQQQQQQ{
         3UUUUUUUV999l
        ;l1111111iOOO!
        ]UUUUUUUUXSSSX;
        IYYYYYYYYY1%%%!si<;_
        1TTTTTTTTTI999!ISY%SSs=_
       ,YYYYYYYYYYYYYY!1Y!YIIYYY1,
       :IIIIIIIIIIIIIIiI|lI;IIIIII.
       ;!!!!i!!!!!!i!!!!!!!!!!!!!!;
     ;!l1IlIil11IlI|I11IlI!I11IlI1^
    ill!i11i!:;i11i!:;i11i!:;i11i;
    ii|!%!i11`!%!i11`!%!i11`!%!i11`
       :I1z1! :I1z1! :I1z1! :I1z1!
        `''''`   `''''`   `''''`   `''''`' WHERE type = 'daily' AND id = 26;
UPDATE signs SET cells = '                     .;;::.          .,,
  `=        I       ;=;;;`        .:;;;:
   ''              .=!!=:       `,;=;;;;;
                 ,!!!!''      _=!!!!!==;;
 ;     =        |lll=`    _=iiii!!!!!!!=
              `i1Il''   .=IIIIlllii|!!!!!
  ,          _111!` .=I111111IIIll|!=''''`
  ^      :: =S%1^.>1S%%YY1111l!^''`  ''
           +YS1ijXXSSSSS1!"''    .*
        ,;1I=!XUUUX%T!''''!            _
    _, .!QQQ$!]ST"`         ;        `
       `;YOOT:`     :.      _i,      ;
        `.''''`  i           1YYSi    ,1,
                           XZ9j1    i1i
_;==!iiiiiii!==;;_,.`      ''^^^^,_;;!|i!
lllllllllllllllllllllliiiiiiilllllllllll' WHERE type = 'daily' AND id = 27;
UPDATE signs SET cells = '
             .><<<<<<<<<<<.
   ._;;;;;;;;!1llllllllll1!_________`
  )8SSSSSSS%%%%%ZZZZZZZZ11111111111I1=`
  X1Q2lTTIIIIIIIIIIIIIIIlllll!!!!!IY|1!;
  X1O{jSZ!!!!?%UU1ZSCZS1ZS12UCZSU1!1!1:!
  31U{j1''!<!!^!UXJXJ2Yj7YJ7YX2YJU1!1!I;=
  31U{jZ...''..!UX]Y]]%X]YjSYjSYjU1!1!l:!
  3IX{!??????????II?II?II?II?II??!!I!l ^
  %lXSSSSSSSSS%YYYYYYY111111111IIIII!i
  %lSSSYlS}Y%lj1IYYI11111|11I!!I!!Il!|
  YlSSS1]X[1Y!X%|11iYYYYY!III=!I=;il;!
  1IYS%YY1YYY1111111111IIIIIIIlllll!;!
  ''T11IIIIllllllliiiiiii|!!!!!!!!!!!!.
     ``````````````````
' WHERE type = 'daily' AND id = 28;
UPDATE signs SET cells = '    ;1llllllllllllllllllllllllllll1;
    !{+a axsscaxsscaxl       +yjy ]!
    !{:i ii<>>ii<>>          :s<s ]!
    !{''~ ~~"~"~~"~"_____     ''I~I ]!
    !{:I ?!!!!?!!!!?!!!!     :?!? ]!
    !{!S .:....:....:....:.....:: ]!
    !{;u ,,...,,...,,...,,....,,, ]!
    !{;l ```  ```  ```  ```   ``` ]!
    ![''~ `''````''````''````''``````'' ]!
    ''!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!''
  _i= )yu _i=     <yy=     <i_ jyi <i_
  |XY ^Y| |XY     ]QQ[     YX{ |Y^ YX{
  >1i.I11,>1i.    _ii,    .i1<,11l.i1<
 :iiiiiiiiiii=    %1jS    =iiiiiiiiiii;
 `llIlYXSlIlI;   :SSSS,   :lIllSX1llIl`
  :====;;====    :1111;    ====;;====:' WHERE type = 'daily' AND id = 29;
UPDATE signs SET cells = '              _xsssssssssssssssssssssss,
              !L.................SiS)1]!
              !211111111111111111111114!
              !{QS}5OZTTTTTTTTT3QQQQQQ]!
        ;,    !{QXs%QGGGGGGGGGGGGGUQQQ]!
    !s_.UE ;y`:(QXTSQZ???????QQQQQQQQQ]!
 ._,;?!iiiiI?`__SyiZQGGGGGGGGGGGGQQQQQ)=
 `YV!I11%Z11l!Q(`%1SQY????????????QQQQ)=
 _!;11!!yX,11l;;`!ijUGXXXXXXXXOQQQQQQQ!=
''?X=11SXOOSY1I|%!!SUQVYYYYYYYYQQQQQQQQ!;
  ;il1<!TI!>1!1, J13QGXXXXXXXXGGGUQQQQ!;
 :??;!I1111l!+?l!UXUQVSSSSSSSSSSOQQQQQ!;
    !Q(;1I''YQ `,QX13OXSSSSSS3gggQQQQQQ!;
    ''`  Y!  ^`;=%%Y%%%%%%%%%%%%%%%%%%%!;
              ;1"""""""l111111111111111;
              `!=======!!!!!!!!!!!!!!!!`' WHERE type = 'daily' AND id = 30;
DROP TABLE plays;
