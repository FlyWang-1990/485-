20230106 liuzy
1,	张力提出，一体机两模块时，上电后都上总线，上位机不能同时升级两个电控
	解决方法：两模块甚至四模块，设备码区分，1,2,3,4，同一个源码文件，选不同的设备码，重复操作多次
2，	原处理：设备码固定0x01,不可更改、配置
	现处理：增加下拉选择框：选择设备码，可以选择6种设备
	注意：  目前版本，电控4个设备，升级可以支持，中控2个设备暂不支持（规划在此，后期备用）
3，	原处理：串口通讯波特率固定115200，下拉选择框其实无用
	现处理：增加波特率配置功能，下拉选择框可选：9600,19200,38400,115200

20230210 liuzy
1,调试的时候，却会捕获一个异常InvalidOperationException，并提示消息：
  “线程间操作无效，从不是创建控件的线程访问它。”
  修改：Control.CheckForIllegalCrossThreadCalls = false;

20230213 liuzy
1，问题现象：收到一幁后，在此进入UART接收中断，却发现只收到一个字节。（单字节触发UART中断）
   修改：在serialPort1_DataReceived()中，增加： Thread.Sleep(80);//50);//

20230214 liuzy
1,单击"test",每次通讯测试失败
  原因：测试时，发送"读取公共寄存器"指令，结果,BOOT程序没有支持公共寄存器操作功能,所以通讯不响应
  修改：改发:SendCmdInfo(),即发送升级信息幁，可以确保BOOT程序能够响应，从而链路测试通过。
2,问题：当前目录没有文件"GPM32F011VCU.bin",单击"test"也会自动生成"EncryptionVcu.bin"空文件，不妥。
  修改：顺序调整，读取"GPM32F011VCU.bin"成功,才会创建"EncryptionVcu.bin"文件。
3，其他3个文件的生成，同样修改：原文件存在，才会创建新文件
  Encryption.bin,  EncryptionVcu.bin,  Production.bin,  ProductionVcu.bin

20240806 liuzy
1，现象：改用平板电脑,WINDOWS系统，因为有多个COM口，而升级COM不是第一个，造成自动识别失败
   修改：将识别出的所有COM口都在下拉菜单中列出，然后手动选择COM，手动切换串口

20240809 liuzy
1，问题现象：有时候项目目录下会生成Encryption.bin文件，但是是0KB的空文件,
   使用者不知道，打开空文件，烧录失败，4处修改：如果读取原始文件失败，长度为0，不会生成加密文件和生产文件
2,修改:如果文件ER_IROM1不存在，不会自动生成Encryption.bin文件
3,修改:如果文件ER_IROM1或GPM32F011Boot.bin不存在，不会自动生成Production.bin文件
4,修改:如果文件GPM32F011VCU不存在，不会自动生成EncryptionVcu.bin文件
5,修改:如果文件GPM32F011VCU或GPM32F011BootVcu.bin不存在，不会自动生成ProductionVcu.bin文件

20240907 liuzy
1,问题:首次test,能成功，再次test，失败，控制器有响应，但上位机收不到。
  分析：好像是没有收完数据，就开始触发中断，造成读取的已收数据不完整，从而接收失败
  解决：在串口接收ISR中，先延时100ms（考虑最大接收数据量）再处理,首次触发中断后的数据也能完整接收
2，加入失败重发5次功能
3，加入待烧文件简单判断功能：字节数太小，字节数太大，字节数4的背书，栈顶地址，复位地址等
	if ((au8Bin.Length<MIN_FILE_BYTE)  || (au8Bin.Length>MAX_FILE_BYTE)
         || ((au8Bin.Length % 4) != 0)
            || (au8Bin[2] != 0x00) || (au8Bin[3] != 0x20)
            || (au8Bin[6] != 0x00) || ((au8Bin[7] != 0x01) && (au8Bin[7] != 0x08)))    //目前支持凌阳,STM32
4，加入自动烧写功能：打开文件后，点击“Auto自动操作”按钮，每次有设备上线，则自动烧写
5，加入窗口背景图片
6，加入中文显示

计划修改，等待与BOOT一同更新,暂时不做：
1，原处理:升级写入最后一个数据块,BOOT自动跳转APP，
         所以上位机收到最后一个固件块的响应,即判断成功，烧写结束
   以后改:升级写入最后一个数据块,BOOT不会跳转APP,等接收到跳转指令,才跳转APP
         所以上位机收到最后跳转指令的响应,即判断成功，烧写结束
2，条件判断做成一个函数OtaCheck()，几处调用
3，升级标记，支持协议，须上位机与下位机APP同步修改

20240929 Liuzy
1,问题现象：使用张平的标准连接线,连好电机,运行上位机,通路测试正常；
			但是，拔插一下连接线，则通路测试失败，此时烧写会闪退
  问题分析：发现：大线重插时，485模块的电源指示灯会闪一下，
			即断一下电，串口会进入关闭状态，从而任何收发操作会失败
  问题修改：自动侦测485模块状态，如果发现关闭（比如拔插一下），
			则作自动打开处理，确保后续收发操作正常
  问题后遗：修改后能实现自动打开，但带来一个问题：重新打开需要等待4秒钟，
			目前不了解C#管理串口的机制，暂时无法解决。

20241010 liuzy
1，修改：如果检测到串口模块重新上线，则作重新打开处理
   说明：串口模块重新打开后，须等待4S，才能进行各种操作
2，修改：点击“test”按钮，先删除原先的两个文件：Encryption.bin和Production.bin
         然后再根据条件，重新生成这两个文件
   解决问题：如果ER_IROM1或GPM32F011Boot.bin不存在，则不会生成两个文件，
             但是两个老文件还在的话，用户可能不知道文件没有更新，会拿来误用
			 删除之后，就不用存在误用情况：只要有文件存在，肯定是新生成的
3，修改：使用#region, #endregion将所有代码分成10块，方便查看、管理

20241220 liuzy
1，外发版本没有区分，新旧版本在一起引起混乱，仅靠文件名，客户不易区分
2，窗体名称增加版本号，作为首个区分
3，窗体背景色文件更换，@".\窗体背景图.jpg"，作为第二个区分。

20250303 liuzy
1,问题：每次打开文件时，默认都是上次的目录，当同名文件换个位置存放时，比较容易搞错
  修改：打开文件，默认路径固定为：执行文件的目录
        dialog.InitialDirectory = AppDomain.CurrentDomain.BaseDirectory;
2，boot缓冲区大小由0x1800调整成0x2000
  byte[] au8SourceBoot= new byte[0x2000];
3，btnTest_Click（），boot文件名由小写改成大写@".\GPM32F011BOOT.bin"，与实际保持一致
4，主界面显示的版本号调整为V102,

待改问题：APP启动后，手动拔插串口设备，自动识别问题
待改问题：没有485模块，也允许生成文件

20250523 liuzy
1,泰比特协议,因跳转模式修改,延迟跳转,即收到固件信息后跳转
  所以修改:发送固件信息后，超时等待时间,
  由1S（MAX_UART_WAIT）,修改成2S(MAX_REQ_WAIT)，代码如下：
  u32OverTime = MAX_REQ_WAIT;//MAX_UART_WAIT;

20250616 liuzy 支持"通过车控升级的电控"设备
1, 增加"车控-电控"设备的支持，即通过车控升级的电控设备，
   目前支持2种，分别为泰比特协议、小安协议
	public const byte DEVICE_MCU_TBT    = 7;
    public const byte DEVICE_MCU_MKD    = 8;
2，泰比特协议，信息幁固件类型，使用0x05-电机控制器MC固件

20250625 liuzy
1,车控应用输入bin文件,文件名由"GPM32F011VCU.bin" 修改为"Gpm32F011Vcu.bin"
2,车控boot输入bin文件,文件名由"GPM32F011BOOT.bin"修改为"Gpm32F011VcuBoot.bin"
3,生成加密临时文件名：EncryptionVcu.bin, EncryptionMcu.bin
4,生成生产    文件名：ProductionVcu.bin, ProductionMcu.bin

20250626
1，文件生成之前,先统一全部清除,避免生成失败时，老文件仍存在
    File.Delete(Application.StartupPath + "\\EncryptionVcu.bin");
    File.Delete(Application.StartupPath + "\\EncryptionMcu.bin");
    File.Delete(Application.StartupPath + "\\ProductionVcu.bin");
    File.Delete(Application.StartupPath + "\\ProductionVcuBoot.bin");
    File.Delete(Application.StartupPath + "\\ProductionMcu.bin");
    File.Delete(Application.StartupPath + "\\ProductionMcuBoot.bin");
2，生成文件，整理成几个函数
  public void GenerateFileEncryption()
  public void GenerateFileProduction()
  public void GenerateFile65K();




20250731 liuzy
1,由于新增“中控通过车控给电控升级”功能，需要追求各种一致性，
  修改一体机内部总线协议，调整MCU通讯数据量，由224byte调整到240byte
2,增加固件检测处理：固件bin的第0x100位置,有放置升级码，校验合格则允许升级
3,增加固件检测处理：固件bin加密区0x1E0位置,放置升级码，校验合格则允许升级

20250825 liuzy
1,增加软件版本号配置，硬件版本号配置
//总体信息
//软件版本号，4字节:高中低+流水记录(或者预留不用)
#define VERSION_SOFT    0x01000100      //软件版本,V01.02.03.00
#define VERSION_HARD    0x00000102      //硬件版本,V00.00.01.02
#define VERSION_DATE    0x20250822      //版本生成日期

#define INFO_PRODUCTION 0x11111111      //产品信息码
#define INFO_FUNCTION   0xFFFFFFFF      //产品功能码
#define INFO_CUSTOMER   0x12345678      //客户信息码
2，在文件bin中增加6个标记：软件版本，硬件板板，日期，产品信息，产品功能，客户信息
    #define FSH_ADDR_VERSION    (FSH_ADDR_APP+0x104)//软件版本标记地址
    #define FSH_ADDR_HARDWARE   (FSH_ADDR_APP+0x108)//硬件版本标记地址
    #define FSH_ADDR_DATE       (FSH_ADDR_APP+0x10C)//年月日期标记地址
    
    #define FSH_ADDR_PROTOCOL   (FSH_ADDR_APP+0x1E0)//协议码  标记地址
    #define FSH_ADDR_PRODUCTION (FSH_ADDR_APP+0x1E4)//产品信息标记地址
    #define FSH_ADDR_FUNCTION   (FSH_ADDR_APP+0x1E8)//产品功能标记地址
    #define FSH_ADDR_CUSTOMER   (FSH_ADDR_APP+0x1EC)//客户信息标记地址

#ifdef _OTA_ENABLE
const u32 otaDevice   __attribute__((at(FSH_ADDR_DEVICE)))      = OTA_DEVICE;
const u32 otaVerSoft  __attribute__((at(FSH_ADDR_VERSION)))     = VERSION_SOFT;
const u32 otaVerHard  __attribute__((at(FSH_ADDR_HARDWARE)))    = VERSION_HARD;
const u32 otaVerDate  __attribute__((at(FSH_ADDR_DATE)))        = VERSION_DATE;

const u32 otaProtocol   __attribute__((at(FSH_ADDR_PROTOCOL)))  = OTA_PROTOCOL;
const u32 otaProduction __attribute__((at(FSH_ADDR_PRODUCTION)))= INFO_PRODUCTION;
const u32 otaInfomation __attribute__((at(FSH_ADDR_FUNCTION)))  = INFO_FUNCTION;
const u32 otaCustomer   __attribute__((at(FSH_ADDR_CUSTOMER)))  = INFO_CUSTOMER;
#endif

3，
