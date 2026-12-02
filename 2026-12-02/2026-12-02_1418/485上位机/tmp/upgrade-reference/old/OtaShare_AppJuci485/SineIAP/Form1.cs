using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Data;
using System.Drawing;
using System.Linq;
using System.Text;
using System.Windows.Forms;

//using log4net;
using System.IO.Ports;
using System.Threading;
using System.Runtime.InteropServices;
using System.IO;

namespace SineIAP
{
public partial class MainForm : Form
{
#region Structures
    public enum FAIL
    {
        MODBUS_ERR_NULL         = 0,        //一切正常,无错误
        MODBUS_ERR_FUNC         = 1,        //功能码错误,非法功能
        MODBUS_ERR_ADDR         = 2,        //地址码错误
        MODBUS_ERR_DATA         = 3,        //数据错误
        MODBUS_ERR_SLAVE_DEV    = 4,        //从站设备故障
        MODBUS_ERR_PROCESSING   = 5,        //处理中,防止主站超时
        MODBUS_ERR_BUSY         = 6,        //从设备忙
        MODBUS_ERR_VERIFY       = 0x08,     //存储奇偶校验差错
        MODBUS_ERR_GATEWAY      = 0x0A,     //不可用网关路径
        MODBUS_ERR_RESPONSE     = 0x0B,     //网关目标设备响应失败
    
        OTA_ERR_MCU_RCV         = 0x10,     //电控通讯故障
        OTA_ERR_DRIVE           = 0x11,     //有驱动电流时禁止升级
        OTA_ERR_SPEED           = 0x12,     //电机转动时禁止升级
        OTA_ERR_OVER_TIME       = 0x13,     //超时禁止升级,默认30分钟
        OTA_ERR_VTG_UNDER       = 0x14,     //欠压时禁止升级
        OTA_ERR_VTG_OVER        = 0x15,     //过压时禁止升级

        OTA_ERR_FILE_SHORT      = 0x20,     //固件文件长度过小
        OTA_ERR_FILE_LARGE      = 0x21,     //固件文件长度过大
        OTA_ERR_FILE_4BYTE      = 0x22,     //固件大小不是4的整数倍
        OTA_ERR_FILE_INFO       = 0x23,     //升级总体升级信息为0
        OTA_ERR_FILE_VERSION    = 0x24,     //固件版本号为0
        OTA_ERR_FILE_CRC        = 0x25,     //固件校验码不一致
        OTA_ERR_BLOCK_NO        = 0x26,     //接收块号与请求块号不符
        OTA_ERR_DEVICE          = 0x27,     //设备类型不匹配

        OTA_ERR_PROTOCOL_TBT    = 0x28,     //协议码不匹配,TBT
        OTA_ERR_PROTOCOL_MKD    = 0x29,     //协议码不匹配,MKD
        OTA_ERR_PROTOCOL_JUCI   = 0x2A,     //协议码不匹配,JUCI
        OTA_ERR_ADDR_STACK      = 0x2B,     //栈顶地址错误
        OTA_ERR_ADDR_RESET      = 0x2C,     //复位地址错误
        OTA_ERR_EXCUTE          = 0x2D,     //固件执行失败
        OTA_ERR_ERASE           = 0x2E,     //固件擦写失败
        OTA_ERR                 = 0x2F,     //总体升级失败
    };

    public enum STATE
    {
        STATE_NULL          = 0x00,             //无状态，无故障，正常
        STATE_DEVICE_OPEN,                      //设备打开成功
        STATE_TESTING,                          //通路测试中
        STATE_TEST_OK,                          //通路测试OK
        STATE_FILE_TRANSFERRING,                //文件传输中
        STATE_FILE_TRANSFER_END,                //文件传输完成
        STATE_FILE_SAVE_OK,                     //文件保存成功
        STATE_FILE_OPEN_OK,                     //文件打开成功

        //条件故障（控制器反馈的OTA禁止故障）
        FAULT_MCU_RECEIVE   = 0x20,             //电控通讯故障
        FAULT_DRIVE         = 0x21,             //驱动禁止OTA，需要停止驱动
        FAULT_SPEED         = 0x22,             //速度禁止OTA，需要静止，待机
        FAULT_OVER_TIME     = 0x23,             //超时禁止OTA：需要重新上电，默认10分钟
        FAULT_VTG_UNDERFLOW = 0x24,             //低压禁止OTA,
        FAULT_VTG_OVERFLOW  = 0x25,             //过压禁止OTA,

        FAULT_FIRMWARE_SHORT,                   //固件文件长度过小
        FAULT_FIRMWARE_LARGE,                   //固件文件长度过大
        FAULT_FIRMWARE_4BYTE,                   //固件大小不是4的整数倍
        FAULT_FIRMWARE_INFO,                    //升级总体升级信息为0
        FAULT_FIRMWARE_VERSION,                 //固件版本号为0
        FAULT_FIRMWARE_CRC,                     //固件校验码不一致
        FAULT_BLOCK_NO,                         //接收块号与请求块号不符
        FAULT_DEVICE,                           //设备类型不匹配
    
        FAULT_PROTOCOL_TBT,                     //协议码不匹配,TBT
        FAULT_PROTOCOL_MKD,                     //协议码不匹配,MKD
        FAULT_PROTOCOL_JUCI,                    //协议码不匹配,JUCI
        FAULT_ADDR_STACK,                       //栈顶地址错误
        FAULT_ADDR_RESET,                       //复位地址错误
        FAULT_EXCUTE,                           //固件执行错误
        FAULT_ERASE,                            //固件擦除错误
        FAULT_OTA,                              // OTA总体错误
        //文件故障
        FAULT_FILE_OPEN,                        //文件未打开
        FAULT_FILE_LENGTH,                      //文件长度错误：太小，太大，或不是4的整数倍
        FAULT_FILE_HEADER,                      //文件头部信息错误：复位、栈顶等
        FAULT_FILE_CRC,                         //文件升级码校验错误
        FAULT_FILE_DEVICE,                      //文件支持设备码错误
        FAULT_FILE_PROTOCOL,                    //文件支持协议码错误
        FAULT_FILE_SAVE,                        //文件保存失败
        //设备故障
        FAULT_DEVICE_OPEN,                      //设备打开失败
        FAULT_DEVICE_INIT,                      //设备初始化失败
        FAULT_DEVICE_START,                     //设备启动失败
        FAULT_DEVIDE_SEND,                      //设备发送失败
        //通讯故障
        FAULT_CONNECT,                          //设备未连接，操作禁止
        FAULT_TEST_FAILURE,                     //通路检测失败
        FAULT_UART_TIME_OVER,                   //超时无应答
        FAULT_UART_RESPONSE,                    //响应故障幁
        //其他故障
        FAULT_WRITE_FAILURE,                    //烧写失败
        FAULT_MAX,
    };

    //TBT infomation
    [StructLayout(LayoutKind.Sequential, Pack = 1)]
public struct INFOMATION
{
    public uint     Device;
    public uint     VerSoft;
    public ushort   VerHard;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 8)]
    public string manufacturer; // 直接使用字符串，MarshalAs指定固定大小
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 8)]
    public string SN; // 直接使用字符串，MarshalAs指定固定大小
    public byte     Customer;
    public byte     Hardware;
}
#endregion//Structures

#region variable
    public const ushort MIN_FILE_BYTE   = (512);
    public const ushort MAX_FILE_BYTE   = (50*1024);
    public const byte MAX_UART_WAIT     = (1000/100);//50;//单位100ms
    public const byte MAX_REQ_WAIT      = (3000/100);
    public const byte MAX_TIME_LOST     = (3000/100);
    public const byte AUTO_INTERVAL     = ( 300/100);
    public const byte MAX_CLICK_WAIT    = (5000/100);//指定时间内统计单击次数

    public const byte DEVICE_MCU1       = 1;
    public const byte DEVICE_MCU2       = 2;
    //public const byte DEVICE_MCU3     = 3;
    //public const byte DEVICE_MCU4     = 4;
    public const byte DEVICE_VCU_TBT    = 5;
    public const byte DEVICE_VCU_MKD    = 6;
    public const byte DEVICE_MCU_TBT    = 7;
    public const byte DEVICE_MCU_MKD    = 8;
    public const byte DEVICE_SHARE_TBT  = 9;
    public const byte DEVICE_SHARE_MKD  = 10;
    
    

    string[] customer = { "雅迪", "爱玛", "绿源","新日","山崎" };
    
    byte[]   au8Match       = new byte[3];      //通路检测,保存3个匹配码,0-设备码，1=读0x03写0x10标识，2-字节长度
    byte[]   au8Version     = new byte[4];
    byte[]   au8VcuSn       = new byte[16];
    byte[]   au8McuSn       = new byte[16];
    byte[]   au8Debug       = new byte[  256];
    ushort[] au16Debug      = new ushort[256];
    int[]    au32Debug      = new int[4];
    ushort[,] au16Tmp       = new ushort[256,2];        //二维数组,调试
    ushort   u16Index       = 0;
    string   strDebug;

    ushort  crcErrCnt       = 0;
    //ushort  u16Receive    = 0;
    ushort  u16BlockRcv     = 0;                //已收块号
    ushort  u16BlockSend    = 0;                //已发块号

    ushort  u16BlockLast    = 0;
    ushort  u16FileBlocks   = 0;
    ushort  u16FileCrc      = 0;
    //ushort u16FileCrcCcitt= 0;
    ushort  u16FileCrcXmodem= 0;
    uint    u32FileBytes    = 0;
    uint    u32FileCrc      = 0;
    uint    u32OverTime     = 0;            //升级超时计时
    
    //LOG日志打印调试模式
    INFOMATION      infoTbt;
    Stream          logStream;
    StreamWriter    logWriter;
    Stream          mcuStream;
    StreamWriter    mcuWriter;
    Stream          allStream;
    StreamWriter    allWriter;
    public uint    u32McuCnt    = 0;
    public bool    bSerialOpen  = false;

    public bool    bLogOpen     = false;
    public bool    bLogSimple   = false;
    public bool    bLogMcu      = false;
    byte    u8ClickProgress = 0;
    uint    u32ClickWait    = 0;            //单击有效计时,5内单击8次

    bool    bRcvFrame   = false;
    bool    bTestStart  = false;
    bool    bTestOk     = false;
    bool    bTestFail   = false;
    bool    bAutoMode   = false;            //自动烧写模式
    bool    bAutoWrite  = false;            //自动烧写启动
    bool    bOnLine     = false;            //目标上线
    byte    u8AutoTime  = 0;                //自动烧写，间隔计时
    byte    u8LostTime  = 0;                //下位机失联计时
	byte    u8Step		= 0;
    byte    u8StepLast  = 0;                //上一次的步骤
    byte    u8Repeat    = 0;
    byte u8MaxBlockByte = 240;

    //显示管理
    bool    bStateUpdate    = false;            //状态栏刷新标记：新状态新故障显示
    STATE   eStateFault     = 0;                //状态故障码
    byte    u8FailCode      = 0;                //故障幁中的故障码
    FAIL    eFailCode       = 0;

    string[] port;
    string fileOpen;
    string fileDest;
    public Thread m_SerialThread;
    byte[] au8Bin       = new byte[0xE000];
    byte[] au8Source    = new byte[0xE000];
    byte[] au8SourceBoot= new byte[0x3000];
    byte[] au8RcvBuf    = new byte[320];
    byte[] au8ListenBuf = new byte[512];

    string mp3PathPower     = @".\提示音.mp3";
    string mp3PathSuccess   = @".\烧写成功.mp3";
    string mp3PathFailure   = @".\请注意烧写失败.mp3";

    string strDeviceShareTbt= "泰比特协议共享控制器";
    string strDeviceShareMkd= "小安  协议共享控制器";
    string strDeviceVcuTbt  = "泰比特协议一体控制器";
    string strDeviceVcuMkd  = "小安  协议一体控制器";
    string strDeviceMcuTbt  = "泰比特协议一体电机";
    string strDeviceMcuMkd  = "小安  协议一体电机";
    string strDeviceMcu1    = "一体电机";
    string strDeviceMcu2    = "一体电机2双模";
    
    byte   u8Device         = 0;                //下拉菜单选择的设备
    ushort u16Device        = 0;                //固件文件中的设备码
    ushort u16Protocol      = 0;                //固件文件中的协议码

    private SerialPort serialPort1  = new SerialPort();
    private SerialPort serialPort2  = new SerialPort();
    private bool bIapStart          = false;//click button "write",start update
    private bool bIapEnd            = false;
    private byte u8IapFail          = 0;
    private readonly byte[] au8SeedTbl = 
    {5,8,6,1,6,3,1,1,       //huyb
     1,4,7,9,5,1,6,2,       //liuzy
     1,5,3,2,1,6,6,8,       //lisheng
     5,2,2,0,3,3,7,1,       //zhangli
    };

    private delegate void DelegateUI(string str);   //
    private DelegateUI updateUI;                    //

    [DllImport("winmm.dll")]
    public static extern uint mciSendString(string lpstrCommand, string lpstrReturnString, uint uReturnLength, uint hWndCallback);
#endregion

#region event-handler-form
public MainForm()
{
    InitializeComponent();

    // 设置窗体的背景图片
    this.BackgroundImage                    = Image.FromFile(@".\窗体背景图.jpg");   //替换为你的图片路径
    this.BackgroundImageLayout              = ImageLayout.Stretch;                  //背景图片铺设模式
    //设置按钮的背景图片
    //this.btnWrite.BackgroundImage         = Image.FromFile(@".\按钮背景图.jpg");   //替换为你的图片路径
    //this.btnWrite.BackgroundImageLayout   = ImageLayout.Center;                   //背景图片布局为居中

    this.timer1.Enabled = true;
    this.timer1.Start();

    Control.CheckForIllegalCrossThreadCalls = false;

    PlayMusic(mp3PathPower);

    infoTbt.SN              = "this is a test!";
    infoTbt.manufacturer    = "manufacturer";
    infoTbt.VerHard         = 0x0201;
    infoTbt.VerSoft         = 0x01020304;
    
    /*
    string directoryPath    = "Log";
    string fileLog          = $"{DateTime.Now:yyyyMMdd}.log";
    string fileDate         = $"[{DateTime.Now:yyyyMMdd,HH:mm:ss}]:\n";
    string pathFile         = Path.Combine(Application.StartupPath, directoryPath, fileLog);
    //创建目录（如果不存在）
    Directory.CreateDirectory(directoryPath);
    //打开(若没有则创建)基于当前日期的文件名（格式：yyyyMMdd.log）
    logStream   = new FileStream(pathFile, FileMode.Append, FileAccess.Write,FileShare.Read);
    logWriter   = new StreamWriter(logStream, Encoding.UTF8);
    bLogOpen    = true;
    LogWrite("\n\n\n"+fileDate);       // 写入内容
    */

    updateUI            = new DelegateUI(RefrushUI);
    this.FormClosing   += new FormClosingEventHandler(MainForm_FormClosing);
    m_SerialThread      = new Thread(new ThreadStart(SerialThreadProc));
    m_SerialThread.Start();
}

private void MainForm_FormClosing(object sender,FormClosingEventArgs e)
{
    if (cmbDevice.SelectedItem != null)
    { 
        string device = cmbDevice.SelectedItem.ToString();
        Properties.Settings.Default.SelectedDevice = device;
        Properties.Settings.Default.Save();
    }

    try
    {
        if (bLogOpen)
        {
            logWriter.Close();
            logStream.Close();
            if (bLogMcu)
            {
                mcuWriter.Close();
                mcuStream.Close();
            }
        }
        if (serialPort1.IsOpen)
        {
            serialPort1.Close();
        }
        this.timer1.Stop();
        StopMusic(mp3PathPower);
        StopMusic(mp3PathFailure);
        StopMusic(mp3PathSuccess);
        Environment.Exit(0);
        Application.Exit();
    }
    catch //(Exception ex)
    {
        //MessageBox.Show("error!", "Error");
    }
}
#endregion

#region Thread
//serial thread proccess
public void SerialThreadProc()
{
    port = SerialPort.GetPortNames();
    if ((null==port) || (0==port.Count()))
    {
        //MessageBox.Show("Serial port does not exist 串口设备不存在！","Error");
        StateUpdate(STATE.FAULT_DEVICE_OPEN);
        //return;
    }
    else if (port.Count() >= 1)
    { 
        serialPort1.PortName        = port[0];
        serialPort1.BaudRate        = 9600;// 115200;//9600;// 
        serialPort1.DataBits        = 8;
        serialPort1.Parity          = Parity.None;//Parity.Even;//
        serialPort1.StopBits        = StopBits.One;
        serialPort1.WriteBufferSize = 32768;
        serialPort1.ReadBufferSize  = 32768;
        serialPort1.DataReceived 
        += new SerialDataReceivedEventHandler(serialPort1_DataReceived);

        for (byte i = 0; i < port.Count(); i++)
        {
            cmbComNo.Items.Add(port[i]);
        }
        cmbComNo.SelectedIndex = cmbComNo.Items.IndexOf(port[0]);
    }

    if (port.Count() == 2)
    {
        bLogMcu                     = true;
        serialPort2.PortName        = port[1];
        serialPort2.BaudRate        = 115200;//9600;// 9600;// 
        serialPort2.DataBits        = 8;
        serialPort2.Parity          = Parity.None;//Parity.Even;//
        serialPort2.StopBits        = StopBits.One;
        serialPort2.WriteBufferSize = 256;
        serialPort2.ReadBufferSize  = 32768;
        //serialPort1.ReceivedBytesThreshold = 1; // 保持最低触发阈值
        serialPort2.DataReceived 
        += new SerialDataReceivedEventHandler(serialPort2_DataReceived);
    }

	cmbBaudrate.Items.Add(9600);
    cmbBaudrate.Items.Add(19200);
    cmbBaudrate.Items.Add(38400);
    cmbBaudrate.Items.Add(115200);
    //波特率在选择设备时，会自动选择，所以此处其实无作用
	cmbBaudrate.SelectedIndex = cmbBaudrate.Items.IndexOf(9600);

    /*//liuzy 20240815: 使用Items.Add(),第一项会重复添加,比如出现两个"电控设备1"
    //cmbDevice.Items.Add(strDeviceMcu1);
    //cmbDevice.Items.Add(strDeviceMcu1);
    cmbDevice.Items.Add(strDeviceMcu1);
    cmbDevice.Items.Add(strDeviceMcu2);
    cmbDevice.Items.Add(strDeviceMcu3);
    cmbDevice.Items.Add(strDeviceMcu4);
    cmbDevice.Items.Add(strDeviceVcuTbt);
    cmbDevice.Items.Add(strDeviceVcuMkd);*/
    cmbDevice.AutoCompleteCustomSource.AddRange(new string[] { strDeviceMcu1 });
    cmbDevice.Items.AddRange(new object[] {
        strDeviceMcu1,    strDeviceMcu2,
        strDeviceVcuTbt,  strDeviceVcuMkd,
        strDeviceMcuTbt,  strDeviceMcuMkd,
        strDeviceShareTbt,strDeviceShareMkd});
        //默认选择，改成上次记忆
    string device = Properties.Settings.Default.SelectedDevice;
    if (string.IsNullOrWhiteSpace(device))
    {
        device = strDeviceShareTbt;
    }
    cmbDevice.SelectedIndex = cmbDevice.Items.IndexOf(device);

    if (device == strDeviceMcu1)            //单模一体电机
    {
        u8Device        = DEVICE_MCU1; 
        u16Device       = 0x0030;
        u16Protocol     = 0x0004;
    }
    else if (device == strDeviceMcu2)       //双模一体电机2
    {
        u8Device        = DEVICE_MCU2;
        u16Device       = 0x0030;
        u16Protocol     = 0x0004;
    }
    else if (device == strDeviceShareMkd)   //小安  协议共享控制器
    {
        u8Device        = DEVICE_SHARE_MKD;
        u16Device       = 0x0030;
        u16Protocol     = 0x0002;
    }
    else if (device == strDeviceShareTbt)   //泰比特协议共享控制器
    {
        u8Device        = DEVICE_SHARE_TBT;
        u16Device       = 0x0030;
        u16Protocol     = 0x0001;
    }
    else if (device == strDeviceVcuTbt)     //泰比特协议一体车控
    {
        u8Device        = DEVICE_VCU_TBT;
        u16Device       = 0x0030;
        u16Protocol     = 0x0001;
    }
    else if (device == strDeviceVcuMkd)     //小安  协议一体车控
    {
        u8Device        = DEVICE_VCU_MKD;
        u16Device       = 0x0030;
        u16Protocol     = 0x0002;
    }
    else if (device == strDeviceMcuTbt)     //泰比特协议一体电机
    {
        u8Device        = DEVICE_MCU_TBT;
        u16Device       = 0x0030;
        u16Protocol     = 0x0001;
    }
    else if (device == strDeviceMcuMkd)     //小安  协议一体电机
    {
        u8Device        = DEVICE_MCU_MKD;
        u16Device       = 0x0030;
        u16Protocol     = 0x0002;
    }

    //u8MaxBlockByte        = 240;

    this.Invoke(updateUI, "update");            //UI show program bar

    while (true)
    {
        try
        {
            if (port.Count()>=1)
            { 
                if (!serialPort1.IsOpen)
                {
                    serialPort1.Close();
                    Thread.Sleep(4000);
                    serialPort1.Open();
                }
            }
        }
        catch (Exception ex)
        {
            //MessageBox.Show("Serial port can not be opened 串口打开失败！", "Error");
            StateUpdate(STATE.FAULT_DEVICE_OPEN);
            Environment.Exit(0);
            Application.Exit();
            // 捕获创建/打开串口时的异常（这是最可能静默崩溃的地方）
            // 将错误信息显示在UI上，而不是让线程默默死掉
            //this.Invoke(new Action(() => lblState.Text = $"串口 {serialPort1.PortName} 初始化失败: {ex.Message}"));
        }
        //finally
        //{
        //    StateUpdate(STATE.FAULT_DEVICE_OPEN);
        //    Environment.Exit(0);
        //    Application.Exit();
        //}

        if (bTestStart)
        {
            if (0 == u32OverTime)
            {
                bTestStart  = false;
                bTestOk     = false;
                bTestFail   = true;
            }
        }
        else if (bIapStart)                //click button "write"
        {
            if (u8FailCode != 0)
            {
                eFailCode       = (FAIL)u8FailCode;
                PlayMusic(mp3PathFailure);
                IapReset();
                u8IapFail       = 1;
                bAutoMode       = false;
            }
			else if (0==u32OverTime)
			{
                u8Repeat++;
                if (u8Repeat < 3)
                {
                    bRcvFrame       = true;
                    u32OverTime     = MAX_UART_WAIT;
                    u8Step          = u8StepLast;
                    u16BlockSend    = u16BlockLast;
                    u8FailCode      = 0;
                }
                else
                {
                    PlayMusic(mp3PathFailure);
                    IapReset();
                    u8IapFail       = 1;
                    bAutoMode       = false;
                    StateUpdate(STATE.FAULT_UART_TIME_OVER);
                }
			}
			else switch (u8Step)
			{
			case 0:
                bRcvFrame   = false;
                crcErrCnt   = 0;
                u8StepLast  = 0;
				SendCmdUpdate();
                //Thread.Sleep(1000);
                u32OverTime = MAX_REQ_WAIT;//MAX_UART_WAIT;
				u8Step++;
                if ((DEVICE_VCU_MKD   == u8Device)
                 || (DEVICE_MCU_MKD   == u8Device)
                 || (DEVICE_SHARE_MKD == u8Device))
                {
                    u8Step = 3;
                }
				break;
			case 1:
				if (bRcvFrame)
				{
                    bRcvFrame   = false;
                    u8StepLast  = 1;
					SendCmdInfo();
                    u32OverTime = MAX_REQ_WAIT;//MAX_UART_WAIT;
					u8Step++;
                    if ((DEVICE_VCU_TBT   == u8Device) || (DEVICE_VCU_MKD   == u8Device)
                     || (DEVICE_MCU_TBT   == u8Device) || (DEVICE_MCU_MKD   == u8Device)
                     || (DEVICE_SHARE_TBT == u8Device) || (DEVICE_SHARE_MKD == u8Device))
                    {
                        u8Step++;
                    }
				}
				break;
			case 2:                                     //步骤2：擦除
				if (bRcvFrame)
				{
                    bRcvFrame   = false;
                    u8StepLast  = 2;
					SendCmdErase();
                    u32OverTime = MAX_UART_WAIT;
					u8Step++;
				}
				break;
			case 3:                                         //步骤3，数据
				if (bRcvFrame)
				{
                    bRcvFrame       = false;
                    u8StepLast      = 3;
                    u16BlockLast    = u16BlockSend;
                    if (u16BlockSend == u16FileBlocks)
					{
						u8Step++;
                        bRcvFrame = true;
					}
                    else
                    {
                        SendData(u16BlockSend);
                        u32OverTime     = MAX_UART_WAIT;
                        if (u16Index<256)
                        {
                            au8Debug[u16Index] = (byte)u16BlockSend;
                        }
                        u16Index++;
                     }
				}
				break;
			case 4:                                         //步骤4，结束幁
				if (bRcvFrame)
				{
                    bRcvFrame   = false;
                    u8StepLast  = 4;
                    SendCmdJmp();
                    u32OverTime = MAX_UART_WAIT;
                    /*bIapEnd     = true;
                    bIapStart   = false;
                    u8IapFail   = 0;
                    u8Step      = 0;
                    u8StepLast  = 0;
                    PlayMusic(mp3PathSuccess);*/
                    u8Step++;
				}
				break;
            case 5:                                         //步骤5,固件校验OK,跳转响应成功
                if (bRcvFrame)
                {
                    bRcvFrame   = false;
                    bIapEnd     = true;
                    bIapStart   = false;
                    u8IapFail   = 0;
                    u8Step      = 0;
                    u8StepLast  = 0;
                    u32OverTime = MAX_UART_WAIT;
                    PlayMusic(mp3PathSuccess);
                }
                break;
            default:
				break;
			}
            //Thread.Sleep(50);// (50);
        }
        else if (bAutoMode)
        {
            if (u8AutoTime > AUTO_INTERVAL)
            {
                u8AutoTime = 0;
                SendTest();
            }
            else
            {
                if (bOnLine&&bAutoWrite)
                {
                    bAutoWrite = false;
                    FileWrite();
                }
            }
        }
        this.Invoke(updateUI, "update");
    }
}
#endregion

#region event-handler-comboBox
void cmbComNo_SelectedIndexChanged(object sender, EventArgs e)
{
    try
    {
        serialPort1.Close();
        serialPort1.PortName = port[cmbComNo.SelectedIndex];
        if (bLogMcu)
        {
            serialPort2.Close();
            serialPort2.PortName = port[cmbComNo.SelectedIndex^0x01];
            serialPort2.Open();
        }
        serialPort1.Open();
    }
    catch //(Exception ex)
    {
        //MessageBox.Show("serial port not exist!", "Error");
    }
}

private void cmbBaudrate_SelectedIndexChanged(object sender, EventArgs e)
{
    if (cmbBaudrate.SelectedIndex == cmbBaudrate.Items.IndexOf(9600))
    {
        serialPort1.BaudRate = 9600;
    }
    else if (cmbBaudrate.SelectedIndex == cmbBaudrate.Items.IndexOf(19200))
    {
        serialPort1.BaudRate = 19200;
    }
    else if (cmbBaudrate.SelectedIndex == cmbBaudrate.Items.IndexOf(38400))
    {
        serialPort1.BaudRate = 38400;
    }
    else if (cmbBaudrate.SelectedIndex == cmbBaudrate.Items.IndexOf(115200))
    {
        serialPort1.BaudRate = 115200;
    }
}

private void cmbDevice_SelectedIndexChanged(object sender, EventArgs e)
{
    if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceMcu1))               //电控设备1
    {
        u8Device        = DEVICE_MCU1;
        u16Device       = 0x0010;
        u16Protocol     = 0x0004;
        //u8MaxBlockByte  = 224;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(115200);
        serialPort1.BaudRate        = 115200;
        LogWrite("\nselected device, MCU1, bps=115200");
    }
    else if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceMcu2))               //电控设备2
    {
        u8Device        = DEVICE_MCU2;
        u16Device       = 0x0010;//0x0011;
        u16Protocol     = 0x0004;
        //u8MaxBlockByte  = 224;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(115200);
        serialPort1.BaudRate        = 115200;
        LogWrite("\nselected device, MCU2, bps=115200");
    }
    else if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceVcuTbt))               //车控设备-泰比特
    {
        u8Device        = DEVICE_VCU_TBT;
        u16Device       = 0x0020;
        u16Protocol     = 0x0001;
        //u8MaxBlockByte  = 240;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(9600);
        serialPort1.BaudRate        = 9600;
        LogWrite("\nselected device, VCU-TBT, bps=9600");
    }
    else if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceVcuMkd))               //车控设别-小安
    {
        u8Device        = DEVICE_VCU_MKD;
        u16Device       = 0x0020;
        u16Protocol     = 0x0002;
        //u8MaxBlockByte  = 240;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(9600);
        serialPort1.BaudRate        = 9600;
        LogWrite("\nselected device, VCU-XiaoAn, bps=9600");
    }
    else if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceMcuTbt))               //车控设备-泰比特
    {
        u8Device        = DEVICE_MCU_TBT;
        u16Device       = 0x0010;
        u16Protocol     = 0x0001;
        //u8MaxBlockByte  = 240;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(9600);
        serialPort1.BaudRate        = 9600;
        LogWrite("\nselected device, MCU-TBT, bps=9600");
    }
    else if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceMcuMkd))               //车控设别-小安
    {
        u8Device        = DEVICE_MCU_MKD;
        u16Device       = 0x0010;
        u16Protocol     = 0x0002;
        //u8MaxBlockByte  = 240;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(9600);
        serialPort1.BaudRate        = 9600;
        LogWrite("\nselected device, MCU-XiaoAn, bps=9600");
    }
    else if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceShareTbt))               //电控设备3
    {
        u8Device        = DEVICE_SHARE_TBT;
        u16Device       = 0x0030;//0x0012;
        u16Protocol     = 0x0001;
        //u8MaxBlockByte  = 224;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(9600);
        serialPort1.BaudRate        = 9600;
        LogWrite("\nselected device, SHARE-TBT, bps=9600");
    }
    else if (cmbDevice.SelectedIndex == cmbDevice.Items.IndexOf(strDeviceShareMkd))               //电控设备4
    {
        u8Device        = DEVICE_SHARE_MKD;
        u16Device       = 0x0030;//0x0013;
        u16Protocol     = 0x0002;
        //u8MaxBlockByte  = 224;
        cmbBaudrate.SelectedIndex   = cmbBaudrate.Items.IndexOf(9600);
        serialPort1.BaudRate        = 9600;
        LogWrite("\nselected device, SHARE-XiaoAn, bps=9600");
    }
}
#endregion

#region RefrushUI

public void StateUpdate(STATE state)
{
    if ((state==STATE.STATE_FILE_OPEN_OK) || (state!=eStateFault))
    {
        eStateFault     = state;
        bStateUpdate    = true;
    }
}
        
public void StateDisplay()                      //状态栏显示
{
    if (!bStateUpdate)
    {
        return;
    }

    bStateUpdate                = false;
    lblState.ForeColor          = System.Drawing.Color.Green;
    if (eStateFault >= STATE.FAULT_MCU_RECEIVE)
    {
        //progressBarIap.Value  = 0;
        lblState.ForeColor      = System.Drawing.Color.Red;
    }
    switch (eStateFault)
    {   //条件故障（控制器反馈的OTA禁止故障）
    case STATE.FAULT_MCU_RECEIVE:
        lblState.Text           = "Failure! 电控通讯异常，请检查电控链路！";
        break;
    case STATE.FAULT_DRIVE:                 //驱动禁止OTA，需要停止驱动
        lblState.Text           = "Failure! 有驱动电流，请停止驱动！";
        break;
    case STATE.FAULT_OVER_TIME:             //超时禁止OTA：需要重新上电，默认10分钟
        lblState.Text           = "Failure! 超时30分钟，请重新开电操作！";
        break;
    case STATE.FAULT_SPEED:                //速度禁止OTA，需要静止，待机
        lblState.Text           = "Failure! 电机有转动，请保持电机静止！";
        break;
    case STATE.FAULT_VTG_UNDERFLOW:         //低压禁止OTA,
        lblState.Text           = "Failure! 低压保护中，请恢复电压！";
        break;
    case STATE.FAULT_VTG_OVERFLOW:          //过压禁止OTA,
        lblState.Text           = "Failure! 高压保护中，请恢复电压！";
        break;
    case STATE.FAULT_FIRMWARE_SHORT:                   //固件文件长度过小
        lblState.Text           = "Failure! 固件文件长度过小！";
        break;
    case STATE.FAULT_FIRMWARE_LARGE:                   //固件文件长度过大
        lblState.Text           = "Failure! 固件文件长度过大！";
        break;
    case STATE.FAULT_FIRMWARE_4BYTE:                   //固件大小不是4的整数倍
        lblState.Text           = "Failure! 固件总字节数不是4的整数倍！";
        break;
    case STATE.FAULT_FIRMWARE_INFO:                    //固件总体升级信息为0
        lblState.Text           = "Failure! 固件升级信息为0！";
        break;
    case STATE.FAULT_FIRMWARE_VERSION:                 //固件版本号为0
        lblState.Text           = "Failure! 固件版本号为0！";
        break;
    case STATE.FAULT_FIRMWARE_CRC:                     //固件校验码不一致
        lblState.Text           = "Failure! 固件校验码错误！";
        break;
    case STATE.FAULT_BLOCK_NO:                         //接收块号与请求块号不符
        lblState.Text           = "Failure! 接收块号与请求块号不一致！";
        break;
    case STATE.FAULT_DEVICE:                           //设备类型不匹配
        lblState.Text           = "Failure! 固件设备码不匹配！";
        break;
    
    case STATE.FAULT_PROTOCOL_TBT:                     //协议码不匹配,TBT
        lblState.Text           = "Failure! 固件协议不匹配,泰比特！";
        break;
    case STATE.FAULT_PROTOCOL_MKD:                     //协议码不匹配,MKD
        lblState.Text           = "Failure! 固件协议不匹配,小安！";
        break;
    case STATE.FAULT_PROTOCOL_JUCI:                    //协议码不匹配,JUCI
        lblState.Text           = "Failure! 固件协议不匹配，聚磁！";
        break;
    case STATE.FAULT_ADDR_STACK:                       //栈顶地址错误
        lblState.Text           = "Failure! 固件堆栈地址错误！";
        break;
    case STATE.FAULT_ADDR_RESET:                       //复位地址错误
        lblState.Text           = "Failure! 固件复位地址错误！";
        break;
    case STATE.FAULT_EXCUTE:                           //固件执行错误
        lblState.Text           = "Failure! 固件执行错误！";
        break;
    case STATE.FAULT_ERASE:                            //固件擦除错误
        lblState.Text           = "Failure! 固件擦除失败！";
        break;
    case STATE.FAULT_OTA:                              // OTA总体错误
        lblState.Text           = "Failure! OTA升级错误！";
        break;
    //文件故障
    case STATE.FAULT_FILE_OPEN:             //文件未打开
        lblState.Text           = "Failure! 文件未打开，请点击Open打开！";
        break;
    case STATE.FAULT_FILE_LENGTH:           //文件长度错误：太小，太大，非4整数
        lblState.Text           = "Failure! 文件长度错，请使用正确文件！";
        break;
    case STATE.FAULT_FILE_HEADER:           //文件头部信息错误：复位、栈顶等
        lblState.Text           = "Failure! 文件头错误，请使用正确文件！";
        break;
    case STATE.FAULT_FILE_CRC:              //文件升级码校验错误
        lblState.Text           = "Failure! 文件校验错，请使用正确文件！";
        break;
    case STATE.FAULT_FILE_DEVICE:
        lblState.Text           = "Failure! 文件设备码错，请使用正确文件！";
        break;
    case STATE.FAULT_FILE_PROTOCOL:         //文件文件协议码错误
        lblState.Text           = "Failure! 文件协议码错，请使用正确文件！";
        break;
    //设备故障
    case STATE.FAULT_DEVICE_OPEN:           //设备打开失败
        lblState.Text           = "Failure! 设备打开失败，请检查设备！";
        break;
    case STATE.FAULT_DEVICE_INIT:           //设备初始化失败
        lblState.Text           = "Failure! 设备初始化失败，请检查设备！";
        break;
    case STATE.FAULT_DEVICE_START:           //设备启动失败
        lblState.Text           = "Failure! 设备启动失败，请检查设备！";
        break;
    case STATE.FAULT_DEVIDE_SEND:           //设备发送故障
        lblState.Text           = "Failure! 发送已失败，请检查设备！";
        break;
    //通讯故障
    case STATE.FAULT_CONNECT:               //设备未连接
        lblState.Text           = "Failure! 设备未连接，请连接设备！";
        break;
    case STATE.FAULT_UART_TIME_OVER:        //超时无应答
        lblState.Text           = "Failure! 超时无应答，请检查设备！";
        break;
        case STATE.FAULT_UART_RESPONSE:
        lblState.Text           = "Failure! 响应故障幁，请检查匹配！";
        break;
    case STATE.FAULT_FILE_SAVE:             //数据保存失败
        lblState.Text           = "Failure! 数据存储失败，请重新操作！";
        break;
    case STATE.FAULT_WRITE_FAILURE:
        lblState.Text           = "Failure! 数据烧写失败，请检查后重新操作！";
        break;

    //状态
    case STATE.STATE_DEVICE_OPEN:
        lblState.Text           = "State:   设备已打开.";
        break;
    case STATE.STATE_TESTING:               //通路测试中
        lblState.ForeColor      = System.Drawing.Color.Black;
        lblState.Text           = "Testing......通路测试中";
        break;
    case STATE.FAULT_TEST_FAILURE:
        lblState.Text           = "Test Failure 通路异常,请检查线路!!!";
        lblInformation.Text     = "Information信息:";
        break;
    case STATE.STATE_TEST_OK:               //通路测试OK
        lblState.Text   = "Test OK 通路正常。版本：";
        lblState.Text  += au8Version[0].ToString()+".";
        lblState.Text  += au8Version[1].ToString()+".";
        lblState.Text  += au8Version[2].ToString("D3")+" ";

        /*if ((DEVICE_VCU_TBT  ==u8Device)
         || (DEVICE_MCU_TBT  ==u8Device)
         || (DEVICE_SHARE_TBT==u8Device))
        {
            for (byte i=0; i<8; i++)
            {
                lblState.Text  += Convert.ToChar((int)au8VcuSn[i]);
            }
        }*/
        
        //信息栏更新
        //lblInformation.Text  = "山崎 053,电机版本：0.1.2，20250713";
        //lblInformation.Text  = "山崎 ";
        //au8Debug[0] = au8McuSn[15];
        //au8Debug[1] = (byte)(au8McuSn[15]%5);
        lblInformation.Text     = "Information信息:";
        if ((au8McuSn[15]>0) && (au8McuSn[11]>=100))
        {
            lblInformation.Text = customer[(byte)(au8McuSn[15]%5)];
            //lblInformation.Text+= au8McuSn[13].ToString("D3");
            //lblInformation.Text+= (au8McuSn[11]-100).ToString("D3");
            lblInformation.Text+= au8Version[2].ToString("D3");
            lblInformation.Text+= " 电机版本：";
            for (byte i=0; i<4; i++)
            {
                lblInformation.Text  += au8McuSn[i+8].ToString()+".";
            }
        }

        if (au8McuSn[0] > 0)
        {
            //删除最后一个".",换成空格
            lblInformation.Text      = lblInformation.Text.Remove(lblInformation.Text.Length-1,1)+" ";
            for (byte i=0; i<16; i++)//8
            {
                lblInformation.Text  += Convert.ToChar((int)au8McuSn[i]);
            }
        }
        break;

    case STATE.STATE_FILE_TRANSFERRING:     //文件传输中
        lblState.ForeColor      = System.Drawing.Color.Black;
        lblState.Text           = "Transferring，文件传输中......";
        break;
    case STATE.STATE_FILE_TRANSFER_END:     //文件传输完成
        lblState.Text           = "Successful。 文件传输完成。";
        break;
    case STATE.STATE_FILE_SAVE_OK:          //数据保存成功
        lblState.Text           = "File Save Ok。数据保存成功。";
        break;
    case STATE.STATE_FILE_OPEN_OK:          //文件打开成功
        lblState.Text       = "File Opened. 文件已打开";
        //信息栏更新
        lblInformation.Text  = "文件长度：";
        lblInformation.Text += "0x"+u32FileBytes.ToString("X")+"=";
        lblInformation.Text += u32FileBytes.ToString()+"bytes";
        lblInformation.Text += "  文件块数：";
        lblInformation.Text += "0x"+u16FileBlocks.ToString("X")+"=";
        lblInformation.Text += u16FileBlocks.ToString();
        lblInformation.Text += "  文件校验：";
        lblInformation.Text += "0x"+u32FileCrc.ToString("X");
        break;
    default:
        //lblState.ForeColor    = System.Drawing.Color.Black;
        //lblState.Text         = "State:操作状态：";
        break;
    }

    if (eStateFault >= STATE.FAULT_MCU_RECEIVE)
    {
        LogWrite("\n"+lblState.Text+"\n");
        //LogWrite("\n"+lblInformation.Text+"\n");
    }
}

//UI show: progress bar
public void RefrushUI(string str)
{
    StateDisplay();

    if (bTestOk)
    {
        bTestOk             = false;
        progressBar1.Value  = 0;
        //lblState.ForeColor = System.Drawing.Color.Green;
        //lblState.Text      = "Test OK 通路正常.       版本号： "
        //                    +au8Version[0].ToString()+", "
        //                    +au8Version[1].ToString()+", "
        //                    +au8Version[2].ToString();
        StateUpdate(STATE.STATE_TEST_OK);
        StateDisplay();
        //lblState.Text      += au8Version[0].ToString();
        //lblState.Text      += au8Version[1].ToString();
        //lblState.Text      += au8Version[2].ToString();
        LogWrite("\n"+lblInformation.Text+"\n");
        LogWrite("\n"+lblState.Text+"\n");
    }
    else if (bTestFail)
    {
        bTestFail           = false;
        progressBar1.Value  = 0;
        //lblState.ForeColor = System.Drawing.Color.Red;
        //lblState.Text      = "Test Failure 通路异常!!!";
        StateUpdate(STATE.FAULT_TEST_FAILURE);
    }
    else if (bTestStart)
    {
        progressBar1.Value  = 0;
        //lblState.ForeColor = System.Drawing.Color.Black;
        //lblState.Text      = "Testing 测试中......";
        StateUpdate(STATE.STATE_TESTING);
    }
    else if (bIapEnd)                           //update complete:  100%
    {
        progressBar1.Value  = 100;
        //lblState.ForeColor = System.Drawing.Color.Green;
        //lblState.Text      = "Write Successfully 烧写成功！";
        StateUpdate(STATE.STATE_FILE_TRANSFER_END);
    }
    else if (u8IapFail != 0)
    {
        progressBar1.Value  = 0;
        //lblState.ForeColor = System.Drawing.Color.Red;
        //lblState.Text      = "Failure 烧写失败!!!";
        //StateUpdate(STATE.FAULT_WRITE_FAILURE);
        switch (eFailCode)
        {
        case FAIL.OTA_ERR_MCU_RCV:          //电控通讯故障
            StateUpdate(STATE.FAULT_MCU_RECEIVE);
            break;
        case FAIL.OTA_ERR_DRIVE:            //有驱动电流时禁止升级
            StateUpdate(STATE.FAULT_DRIVE);
            break;
        case FAIL.OTA_ERR_SPEED:            //电机转动时禁止升级
            StateUpdate(STATE.FAULT_SPEED);
            break;
        case FAIL.OTA_ERR_OVER_TIME:        //超时禁止升级,默认10分钟
            StateUpdate(STATE.FAULT_OVER_TIME);
            break;
        case FAIL.OTA_ERR_VTG_UNDER:        //欠压时禁止升级
            StateUpdate(STATE.FAULT_VTG_UNDERFLOW);
            break;
        case FAIL.OTA_ERR_VTG_OVER:         //过压时禁止升级
            StateUpdate(STATE.FAULT_VTG_OVERFLOW);
            break;

        case FAIL.OTA_ERR_FILE_SHORT:     //固件文件长度过小
            StateUpdate(STATE.FAULT_FIRMWARE_SHORT);
            break;
        case FAIL.OTA_ERR_FILE_LARGE:     //固件文件长度过大
            StateUpdate(STATE.FAULT_FIRMWARE_LARGE);
            break;
        case FAIL.OTA_ERR_FILE_4BYTE:     //固件大小不是4的整数倍
            StateUpdate(STATE.FAULT_FIRMWARE_4BYTE);
            break;
        case FAIL.OTA_ERR_FILE_INFO:     //升级总体升级信息为0
            StateUpdate(STATE.FAULT_FIRMWARE_INFO);
            break;
        case FAIL.OTA_ERR_FILE_VERSION:     //固件版本号为0
            StateUpdate(STATE.FAULT_FIRMWARE_VERSION);
            break;
        case FAIL.OTA_ERR_FILE_CRC:     //固件校验码不一致
            StateUpdate(STATE.FAULT_FIRMWARE_CRC);
            break;
        case FAIL.OTA_ERR_BLOCK_NO:     //接收块号与请求块号不符
            StateUpdate(STATE.FAULT_BLOCK_NO);
            break;
        case FAIL.OTA_ERR_DEVICE:     //设备类型不匹配
            StateUpdate(STATE.FAULT_DEVICE);
            break;

        case FAIL.OTA_ERR_PROTOCOL_TBT:     //协议码不匹配,TBT
            StateUpdate(STATE.FAULT_PROTOCOL_TBT);
            break;
        case FAIL.OTA_ERR_PROTOCOL_MKD:     //协议码不匹配,MKD
            StateUpdate(STATE.FAULT_PROTOCOL_MKD);
            break;
        case FAIL.OTA_ERR_PROTOCOL_JUCI:     //协议码不匹配,JUCI
            StateUpdate(STATE.FAULT_PROTOCOL_JUCI);
            break;
        case FAIL.OTA_ERR_ADDR_STACK:     //栈顶地址错误
            StateUpdate(STATE.FAULT_ADDR_STACK);
            break;
        case FAIL.OTA_ERR_ADDR_RESET:     //复位地址错误
            StateUpdate(STATE.FAULT_ADDR_RESET);
            break;
        case FAIL.OTA_ERR_EXCUTE:       //固件执行失败
            StateUpdate(STATE.FAULT_EXCUTE);
            break;
        case FAIL.OTA_ERR_ERASE:        //固件擦写失败
            StateUpdate(STATE.FAULT_ERASE);
            break;
        case FAIL.OTA_ERR:              //总体升级失败
            StateUpdate(STATE.FAULT_OTA);
            break;
        default:
            StateUpdate(STATE.FAULT_WRITE_FAILURE);
            break;
        }
    }
    else if (!bIapStart)                             //not start:        0%
    {
        progressBar1.Value  = 0;
        //lblState.ForeColor = System.Drawing.Color.Black;
        //lblState.Text      = "State 操作状态:";
        //StateUpdate(STATE.STATE_NULL);
    }
    else if (u16BlockSend < u16FileBlocks)
    {
        uint tmp            = u16BlockSend;
        tmp                *= 100;
        tmp                /= (uint)u16FileBlocks;
        progressBar1.Value  = (byte)tmp;
        //lblState.ForeColor = System.Drawing.Color.Blue;
        //lblState.Text      = "writing 烧写中...";
        StateUpdate(STATE.STATE_FILE_TRANSFERRING);
    }
}
#endregion

#region event-protocol
private void SendTest()     //test line
{   //读请求:01 03 00 00 00 01 84 0A
    LogWrite("\ntest:");
    byte[] buffer       = new byte[16];
    if (!serialPort1.IsOpen)
    {
        StateUpdate(STATE.FAULT_DEVICE_OPEN);
    }
    else if ((DEVICE_VCU_MKD   == u8Device)
     || (DEVICE_MCU_MKD   == u8Device)
     || (DEVICE_SHARE_MKD == u8Device))                      //小安中控
    {
        buffer[0]       = 0xAA;
        buffer[1]       = 0x55;
        buffer[2]       = 0x10;                     //地址码
        buffer[3]       = 0x11;                     //获取控制器信息
        buffer[4]       = 0x00;
        buffer[5]       = 0x21;                     //CHKSUM
        au8Match[0]     = 0x11;
        au8Match[1]     = 0x00;
        au8Match[2]     = 0x00;
        SerialWrite(buffer, 0, 6);
        LogWrite("\n"+BytesToHex(buffer, 6));
    }
    else
    {
        buffer[0]       = u8Device;                 //4个电控
        buffer[1]       = 0x03;
        buffer[2]       = 0x00;
        buffer[3]       = 0x00;
        buffer[4]       = 0x00;
        buffer[5]       = 0x01;
        au8Match[0]     = buffer[0];
        au8Match[1]     = buffer[1];
        au8Match[2]     = 2;
        if ((DEVICE_VCU_TBT   == u8Device)
         || (DEVICE_MCU_TBT   == u8Device)
         || (DEVICE_SHARE_TBT == u8Device))                  //TBT中控
        {
            buffer[0]   = 0x04;
            buffer[2]   = 0xA0;
            buffer[3]   = 0x00;
            buffer[5]   = 0x16;//22
            au8Match[0] = buffer[0];
            au8Match[2] = (byte)(buffer[5]*2);
        }
        ushort crc      = GetCRC16Modbus(buffer, 6);
        buffer[6]       = (byte)crc;              //crc16low
        buffer[7]       = (byte)(crc >> 8);       //crc16High
        SerialWrite(buffer, 0, 8);
        LogWrite("\n"+BytesToHex(buffer, 8));
    }
}
private void SendCmdUpdate()                //update request
{
    LogWrite("\nupdate:");
    byte[] buffer = new byte[16];

    if ((DEVICE_VCU_MKD   == u8Device)
     || (DEVICE_MCU_MKD   == u8Device)
     || (DEVICE_SHARE_MKD == u8Device))         //小安中控
    {
        buffer[0] = 0xAA;
        buffer[1] = 0x55;
        buffer[2] = 0x10;
        buffer[3] = 0x1A;
        buffer[4] = 0x05;
        buffer[5] = 0x01;
        if (DEVICE_MCU_MKD == u8Device)
        {
            buffer[5] += 100;
        }

        buffer[6] = (byte)(u32FileBytes >> 24);     //bytes3
        buffer[7] = (byte)(u32FileBytes >> 16);     //bytes2
        buffer[8] = (byte)(u32FileBytes >> 8);      //bytes1
        buffer[9] = (byte)(u32FileBytes >> 0);      //bytes0
        buffer[10] = 0;                             //CHKSUM
        for (byte i = 0; i < 8; i++)
        {
            buffer[10] += buffer[2 + i];            //CHKSUM
        }
        SerialWrite(buffer, 0, 11);
        LogWrite("\n"+BytesToHex(buffer, 11));
    }
    else if (u8Device <= 2)//4)                      //电控设备1~4
    {
        buffer[0] = u8Device;// 0x01;
        buffer[1] = 0x10;
        buffer[2] = 0x03;
        buffer[3] = 0x0A;
        buffer[4] = 0x00;
        buffer[5] = 0x01;
        buffer[6] = 0x02;
        buffer[7] = 0x00;
        buffer[8] = 0x01;
        ushort crc = GetCRC16Modbus(buffer, 9);
        buffer[9] = (byte)crc;                //crc16low
        buffer[10] = (byte)(crc >> 8);         //crc16High
        SerialWrite(buffer, 0, 11);
        LogWrite("\n"+BytesToHex(buffer, 11));
    }
    else if ((DEVICE_VCU_TBT   == u8Device)
           ||(DEVICE_MCU_TBT   == u8Device)
           ||(DEVICE_SHARE_TBT == u8Device))                     //中控设备泰比特协议
    {   //04 45 01 00 11 51
        buffer[0] = 0x04;
        buffer[1] = 0x45;
        buffer[2] = 0x01;
        buffer[3] = 0x00;
        ushort crc = GetCRC16Modbus(buffer, 4);
        buffer[4] = (byte)crc;                //crc16low
        buffer[5] = (byte)(crc >> 8);         //crc16High
        SerialWrite(buffer, 0, 6);
        LogWrite("\n"+BytesToHex(buffer, 6));
    }
}

private void SendCmdErase()                     //flash erase
{
    if (u8Device <= 2)//4)                        //电控设备1~4
    {
        LogWrite("\nerase:");
        byte[] buffer = new byte[11];
        buffer[0] = u8Device;// 0x01;
        buffer[1] = 0x10;
        buffer[2] = 0x03;
        buffer[3] = 0x0B;
        buffer[4] = 0x00;
        buffer[5] = 0x01;
        buffer[6] = 0x02;
        buffer[7] = 0x00;
        buffer[8] = 0x01;
        ushort crc = GetCRC16Modbus(buffer, 9);
        buffer[9] = (byte)crc;              //crc16low
        buffer[10] = (byte)(crc >> 8);      //crc16High
        SerialWrite(buffer, 0, 11);
        LogWrite("\n"+BytesToHex(buffer, 11));
    }
}

private void SendCmdInfo()     //update infomation
{
    LogWrite("\ninformation:");
    byte[] buffer = new byte[32];
    if (u8Device <= 2)//4)
    {
        buffer[0] = u8Device;// 0x01;     //device code
        buffer[1] = 0x10;     //function:write
        buffer[2] = 0x03;     //addr
        buffer[3] = 0x05;     //addr,infomation
        buffer[4] = 0x00;
        buffer[5] = 0x05;     //units
        buffer[6] = 0x0A;     //bytes

        buffer[7] = (byte)(u16FileBlocks >> 8);
        buffer[8] = (byte)(u16FileBlocks);

        buffer[9] = (byte)(u32FileBytes >> 24);   //bytes3
        buffer[10] = (byte)(u32FileBytes >> 16);   //bytes2
        buffer[11] = (byte)(u32FileBytes >> 8);    //bytes1
        buffer[12] = (byte)(u32FileBytes);         //bytes0

        buffer[13] = (byte)(u32FileCrc >> 24);                       //crc
        buffer[14] = (byte)(u32FileCrc >> 16);
        buffer[15] = (byte)(u32FileCrc >> 8);
        buffer[16] = (byte)(u32FileCrc);

        ushort crc = GetCRC16Modbus(buffer, 17);
        buffer[17] = (byte)crc;             //crc16low
        buffer[18] = (byte)(crc >> 8);      //crc16High
        SerialWrite(buffer, 0, 19);
        LogWrite("\n"+BytesToHex(buffer, 19));
    }
    else if ((DEVICE_VCU_TBT   == u8Device)
           ||(DEVICE_MCU_TBT   == u8Device)
           ||(DEVICE_SHARE_TBT == u8Device))                     //中控设备泰比特
    {//04 45 13 16 00 01 02 03 04 05 06 07 08 09 01 02 02 01 02 03 00 00 00 30 00 00 D8 7D
        buffer[0] = 0x04;     //device code
        buffer[1] = 0x45;     //function:update
        buffer[2] = 0x13;     //command
        buffer[3] = 0x16;     //length
        for (byte i = 0; i < 10; i++)
        {
            buffer[4 + i] = i;
        }
        buffer[14] = 0x01;
        buffer[15] = 0x02;     //
        //buffer[16] = 0x02;     //主控制器固件,车控
        //if (DEVICE_MCU_TBT == u8Device)
        //{
            buffer[16] = 0x05; //电机控制器MC固件
        //}

        buffer[17] = 0x01;
        buffer[18] = 0x02;     //
        buffer[19] = 0x03;     //
        if (DEVICE_MCU_TBT == u8Device)
        {
            buffer[19] += 100;//0x80; //电机控制器MC固件
        }

        buffer[20] = (byte)(u32FileBytes >> 24);    //bytes3
        buffer[21] = (byte)(u32FileBytes >> 16);    //bytes2
        buffer[22] = (byte)(u32FileBytes >> 8);     //bytes1
        buffer[23] = (byte)(u32FileBytes);          //byte0

        buffer[24] = (byte)(u16FileCrc >> 8);       //crc
        buffer[25] = (byte)(u16FileCrc);

        ushort crc = GetCRC16Modbus(buffer, 26);
        buffer[26] = (byte)crc;             //crc16low
        buffer[27] = (byte)(crc >> 8);      //crc16High
        SerialWrite(buffer, 0, 28);
        LogWrite("\n"+BytesToHex(buffer, 28));
    }
}

private void SendCmdJmp()
{
    LogWrite("\nexecute:");
    byte[] buffer = new byte[16];
    if (u8Device <= 2)//4)
    {
        buffer[0] = u8Device;// 0x01;
        buffer[1] = 0x10;
        buffer[2] = 0x03;
        buffer[3] = 0x0C;
        buffer[4] = 0x00;
        buffer[5] = 0x01;
        buffer[6] = 0x02;
        buffer[7] = 0x00;
        buffer[8] = 0x01;
        ushort crc = GetCRC16Modbus(buffer, 9);
        buffer[9] = (byte)crc;              //crc16low
        buffer[10] = (byte)(crc >> 8);      //crc16High
        SerialWrite(buffer, 0, 11);
        LogWrite("\n"+BytesToHex(buffer, 11));
    }
    else if ((DEVICE_VCU_TBT   == u8Device)
           ||(DEVICE_MCU_TBT   == u8Device)
           ||(DEVICE_SHARE_TBT == u8Device))
    {   //04 45 AA 00 6E 61
        SendCmdInfo();
    }
    else if ((DEVICE_VCU_MKD   == u8Device)
           ||(DEVICE_MCU_MKD   == u8Device)
           ||(DEVICE_SHARE_MKD == u8Device))
    {   //AA 55 10 1C 04 00 00 2B 73 CE
        buffer[0] = 0xAA;
        buffer[1] = 0x55;
        buffer[2] = 0x10;
        buffer[3] = 0x1C;
        buffer[4] = 0x04;
        buffer[5] = 0x00;
        buffer[6] = 0x00;
        buffer[7] = (byte)(u16FileCrcXmodem >> 8);//(u16LiuTest >> 8);//
        buffer[8] = (byte)(u16FileCrcXmodem >> 0);//(u16LiuTest >> 0);//
        byte chksum = 0;
        for (byte i = 0; i < (buffer[4] + 3); i++)
        {
            chksum += buffer[2 + i];
        }
        buffer[9] = chksum;
        SerialWrite(buffer, 0, 10);
        LogWrite("\n"+BytesToHex(buffer, 10));
    }
}

//32位CRC,因子32+26+23+22+16+12+11+10+8+7+5+4+2+1+0(0x04C11DB7)
//00                            --> B4 BF 08 4E( 1个数,0x4E08BFB4)
//00 01                         --> CA 79 76 04( 2个数,0x047679CA)
//00 01 02                      --> B2 87 FF 6C( 3个数,0x6CFF87B2)
//00 01 02 03                   --> 2A C9 6D 6B( 4个数,0x6B6DC92A)
//00 01 02 03 04                --> 2A 51 23 F9( 5个数,0xF923512A)
//00 01 02 03 04 05             --> FD 4C E5 9F( 6个数,0x9FE54CFD)
//00 01 02 03 04 05 06          --> 91 A6 98 E2( 7个数,0xE298A691)
//00 01 02 03 04 05 06 07       --> 12 DC CA 4A( 8个数,0x4ACADC12)
//00 01 02 03 04 05 06 07 08    --> 19 59 D8 F7( 9个数,0xF7D85919)
//00 01 02 03 04 05 06 07 08 09 --> 03 44 6F 6D(10个数,0x6D6F4403)
static uint GetCRC32(byte[] pDataBytes, uint length)
{
    uint crc = 0xFFFFFFFF;
    const uint polynomial = 0x04C11DB7;
    uint index = 0;
    while (length > 0)
    {
        byte mask = 0x80;
        byte data = (byte)pDataBytes[index++];
        for (int i=0; i<8; i++)
        {
            if ((crc&0x80000000) == 0x80000000)
            {
                crc <<= 1;
                crc ^= polynomial;
            }
            else
            {
                crc <<= 1;
            }
            if ((data&mask) == mask)
            {
                crc ^= polynomial;
            }
            mask >>= 1;
        }
        length--;
    }
    return crc;
}

//16位CRC校验，因子X16+X15+X2+1 = 0x8005 (反过来0xA001)
//宽度16, 初始FFFF, 结果异或0000,多项式8005
//00                            --> 00 00 (共01个数,0x0000=0)
//00 01                         --> C0 70 (共02个数,0x70C0=28864)
//00 01 02                      --> F1 91 (共03个数,0x91F1=37361)
//00 01 02 03                   --> 10 85 (共04个数,0x8510=34064)
//00 01 02 03 04                --> 85 0F (共05个数,0x0F85=3973 )
//00 01 02 03 04 05             --> 0E A0 (共06个数,0xA00E=40974)
//00 01 02 03 04 05 06          --> A1 C6 (共07个数,0xC6A1=50849)
//00 01 02 03 04 05 06 07       --> 46 7A (共08个数,0x7A46=31302)
//00 01 02 03 04 05 06 07 08    --> FA 34 (共09个数,0x34FA=13562)
//00 01 02 03 04 05 06 07 08 09 --> 74 45 (共10个数,0x4574=17780)

//const u8 test[10] = {0,1,2,3,4,5,6,7,8,9};
//u16 crc           = UartGetCrc16Modbus(0xFFFF,test,10);

//MODBUS:16+15+3+1+0, polynomial = 0x8005//倒过来0xA001
static ushort GetCRC16Modbus(byte[] pDataBytes, uint length)
{
    ushort crc      = 0xFFFF;
    ushort polynom  = 0xA001;
    for (int i = 0; i < length; i++)
    {
        crc ^= pDataBytes[i];
        for (int j = 0; j < 8; j++)
        {
            if ((crc&0x0001) == 0x0001)
            {
                crc >>= 1;
                crc ^= polynom;
            }
            else
            {
                crc >>= 1;
            }
        }
    }
    return crc;
}

/*
//CCITT 16位CRC校验, 因子X16+X12+X5+1 = 0x1021 (反过来0x8408)
//宽度16, 初始0000, 结果异或0000, 多项式1021,有输入反转,有输出反转
//00 01                         --> 89 11 (共02个数,0x1189)
//00 01 02                      --> CA 3A (共03个数,0x3ACA)
//00 01 02 03                   --> F7 5B (共04个数,0x5BF7)
//00 01 02 03 04                --> 4F C5 (共05个数,0xC54F)
//00 01 02 03 04 05             --> 9B ED (共06个数,0xED9B)
//00 01 02 03 04 05 06          --> 81 4F (共07个数,0x4F81)
//00 01 02 03 04 05 06 07       --> 71 E1 (共08个数,0xE171)
//00 01 02 03 04 05 06 07 08    --> A7 EE (共09个数,0xEEA7)
//00 01 02 03 04 05 06 07 08 09 --> 4C 9A (共10个数,0x4C9A)
static ushort GetCRC16Ccitt(byte[] pDataBytes, uint length)
{
    ushort crc      = 0;//0xFFFF;
    ushort polynom  = 0x8408;//0x1021倒过来
    for (int i = 0; i < length; i++)
    {
        crc ^= pDataBytes[i];
        for (int j = 0; j < 8; j++)
        {
            if ((crc & 0x0001) == 0x0001)
            {
                crc >>= 1;
                crc  ^= polynom;
            }
            else
            {
                crc >>= 1;
            }
        }
    }
    return crc;
}*/

//XMODEM 16位CRC校验,因子X16+X12+X5+1, polynomial = 0x1021
//00                            --> 00 00
//00 01                         --> 10 21
//00 01 02                      --> 13 73
//00 01 02 03                   --> 61 31
//00 01 02 03 04                --> 0D 03
//00 01 02 03 04 05             --> 82 08
//00 01 02 03 04 05 06          --> D9 0C
//00 01 02 03 04 05 06 07       --> 26 B3
//00 01 02 03 04 05 06 07 08    --> 76 AC
//00 01 02 03 04 05 06 07 08 09 --> 23 78
//宽度16,多项式0x1021,初始值0x0000,异或值0x0000,无输入反转,无输出反转
//初始值0x0000,低位在后,高位在前,结果与0x0000异或
static ushort GetCRC16Xmodem(byte[] pDataBytes, uint length)
{
    ushort crc = 0x0000;
    ushort polynom = 0x1021;
    for (int i = 0; i < length; i++)
    {
        crc ^= (ushort)((ushort)pDataBytes[i] << 8);
        for (int j = 0; j < 8; j++)
        {
            if ((crc & 0x8000) == 0x8000)
            {
                crc <<= 1;
                crc ^= polynom;
            }
            else
            {
                crc <<= 1;
            }
        }
    }
    return crc;
}
/*
static ushort UartGetCrc16Xmodem( byte[] pData, uint length)
{
    ushort crc      = 0x0000;
    ushort polynom  = 0x1021;
    if ((pData!=NULL) && (length>0))
    {
        while (length--)
        {
            crc            ^= (u16)(*pData++)<<8;
            for (u8 i=0; i<8; i++)
            {
                if (crc&0x8000)
                {
                    crc   <<= 1;
                    crc  ^= polynom;
                }
                else
                {
                    crc   <<= 1;
                }
            }
        }
    }
    return(crc);
}*/

//发送固件块
private void SendData(ushort block)
{
    //LogWrite("\nfirmware:");
    byte[] sndBuf   = new byte[256];
    ushort len      = 0;
    long start      = block;
    start          *= u8MaxBlockByte;
    long length     = u32FileBytes;
    length         -= start;
    if (length > u8MaxBlockByte)
    {
        length      = u8MaxBlockByte;
    }

    if ((DEVICE_VCU_MKD   == u8Device)
     || (DEVICE_MCU_MKD   == u8Device)
     || (DEVICE_SHARE_MKD == u8Device))
    {
        sndBuf[0] = 0xAA;
        sndBuf[1] = 0x55;                 //function
        sndBuf[2] = 0x10;
        sndBuf[3] = 0x1B;
        sndBuf[4] = (byte)(length + 2);
        sndBuf[5] = (byte)((block + 1) >> 8);
        sndBuf[6] = (byte)((block + 1) >> 0);
        byte chksum = (byte)(sndBuf[2] + sndBuf[3] + sndBuf[4] + sndBuf[5] + sndBuf[6]);
        for (byte i = 0; i < (sndBuf[4] - 2); i++)
        {
            byte data = (byte)au8Bin[start + i];
            //encrypt
            //if ((i<32) && (block>0) && (block!=(u16FileBlocks-1)))
            //{
            //    data ^= au8SeedTbl[i];//liutest
            //}
            sndBuf[7 + i] = data;
            chksum += data;
        }

        sndBuf[sndBuf[4] + 5] = chksum;
        SerialWrite(sndBuf, 0, (int)(sndBuf[4] + 6));
        //LogWrite("\n"+BytesToHex(sndBuf, (uint)(sndBuf[4] + 6)));
        uint n = (uint)(sndBuf[4] + 6);
        if (bLogSimple && (n>32))
        {
            LogWrite(BytesToHex(sndBuf, 32));
        }
        else
        {
            LogWrite("\n"+BytesToHex(sndBuf, n));
        }    
        return;
    }
    else if (u8Device <= 2)//4)
    {
        sndBuf[0] = u8Device;// 0x01;                 //device code
        sndBuf[1] = 0x10;                 //function
        sndBuf[2] = 0x03;
        sndBuf[3] = 0x0D;
        sndBuf[4] = 0x00;
        sndBuf[5] = (byte)((length + 2) >> 1);
        sndBuf[6] = (byte)(length + 2);
        sndBuf[7] = (byte)(block >> 8);
        sndBuf[8] = (byte)block;
        len = 9;
        for (byte i = 0; i < length; i++)
        {
            byte data = (byte)au8Bin[start + i];
            //encrypt
            //if ((i<32) && (block>0) && (block!=(u16FileBlocks-1)))
            //{
            //    data ^= au8SeedTbl[i];//liutest
            //}
            sndBuf[len++] = data;
        }
    }
    else if ((DEVICE_VCU_TBT   == u8Device)
           ||(DEVICE_MCU_TBT   == u8Device)
           ||(DEVICE_SHARE_TBT == u8Device))                         //中控设备泰比特协议
    {
        //升级数据+响应
        //04 45 15 3A 01 02 03 02 00 00 00 01 00 00
        //			00 02 00 20 09 20 00 01 07 4A 10 68 04 21 08 43
        //			10 60 02 24 05 4B 18 46 02 21 49 1C 81 42 FC D3
        //			90 6A 20 43 90 62 F6 E7 00 20 02 51 A0 BB 0D 00 F2 B3
        //04 45 16 13 00 01 02 02 00 01 00 01 02 03 04 05 06 07 08 09 01 02 03 4B A8
        sndBuf[0] = 0x04;                 //device code
        sndBuf[1] = 0x45;                 //function
        sndBuf[2] = 0x15;               //key
        sndBuf[3] = (byte)(length + 10);      //length
        sndBuf[4] = 0x01;
        sndBuf[5] = 0x02;
        sndBuf[6] = 0x03;
        //sndBuf[7] = 0x02;
        //if (DEVICE_MCU_TBT == u8Device)
        //{
            sndBuf[7] = 0x05;
        //}
        sndBuf[8] = (byte)(block >> 8);
        sndBuf[9] = (byte)block;
        sndBuf[10] = (byte)(u16FileBlocks >> 8);
        sndBuf[11] = (byte)u16FileBlocks;
        sndBuf[12] = 0x00;
        sndBuf[13] = 0x00;
        len = 14;
        for (byte i = 0; i < length; i++)
        {
            byte data = (byte)au8Bin[start + i];
            //encrypt
            //if ((i<32) && (block>0) && (block!=(u16FileBlocks-1)))
            //{
            //    data ^= au8SeedTbl[i];//liutest
            //}
            sndBuf[len++] = data;
        }
    }
    ushort crc      = GetCRC16Modbus(sndBuf, len);
    sndBuf[len++]   = (byte)crc;            //crc16 low
    sndBuf[len++]   = (byte)(crc>>8);       //crc16 high
    SerialWrite(sndBuf, 0, len);

    if (bLogSimple && (len>32))
    {
        LogWrite(BytesToHex(sndBuf, 32));
    }
    else
    {
        LogWrite("\n"+BytesToHex(sndBuf, (uint)len));
    }    
}
#endregion

#region event-service
public static void PlayMusic(string p_FileName)
{
    try
    {
        //LogWrite("\nPlay music:");
        mciSendString(@"close temp_music", " ", 0, 0);
        //mciSendString(@"open " + p_FileName + " alias temp_music", " ", 0, 0);
        mciSendString(@"open """ + p_FileName + @""" alias temp_music", null, 0, 0);
        mciSendString(@"play temp_music", " ", 0, 0);
    }
    catch { }
}

public static void StopMusic(string p_FileName)
{
    try
    {
        //LogWrite("\nStop music:");
        mciSendString(@"close " + p_FileName, " ", 0, 0);
    }
    catch { }
}
public void SerialWrite(byte[] buffer, int offset,int count)
{
    if (serialPort1.IsOpen)
    {
        serialPort1.Write(buffer, offset, count);
    }
}

public void LogWrite(string log)
{
    if (bLogOpen)
    {
        logWriter.Write(log);
        logWriter.Flush();                         //立即将数据写入磁盘
        
        if (bLogMcu)
        {
            allWriter.Write(log);
            allWriter.Flush();                         //立即将数据写入磁盘
        }
    }
}

public void McuWrite(string log)
{
    if (bLogMcu)
    {
        mcuWriter.Write(log);
        mcuWriter.Flush();                         //立即将数据写入磁盘

        allWriter.Write("\t\t\t"+log);
        allWriter.Flush();                         //立即将数据写入磁盘
    }
}
public void FileWrite()
{
    try
    {
        au8Bin = File.ReadAllBytes(fileOpen);
        ushort device   = au8Bin[0x101];
        device        <<= 8;
        device         += au8Bin[0x100];
        byte protocol0  = (byte)(au8Bin[0x1E0]^au8SeedTbl[0]);
        byte protocol1  = (byte)(au8Bin[0x1E1]^au8SeedTbl[1]);
        byte protocol2  = (byte)(au8Bin[0x1E2]^au8SeedTbl[2]);
        byte protocol3  = (byte)(au8Bin[0x1E3]^au8SeedTbl[3]);
        ushort protocol = protocol1;
        protocol      <<= 8;
        protocol       += protocol0;
        if ((au8Bin.Length<MIN_FILE_BYTE) || (au8Bin.Length>MAX_FILE_BYTE)
         || ((au8Bin.Length % 4) != 0))
        {
            //MessageBox.Show("文件错误：无效的长度!", "Error");
            StateUpdate(STATE.FAULT_FILE_LENGTH);
        }
        else if ((au8Bin[2] != 0x00) || (au8Bin[3] != 0x20)
              || (au8Bin[6] != 0x00) || ((au8Bin[7] != 0x01) && (au8Bin[7] != 0x08)))    //目前支持凌阳,STM32
        {
            //MessageBox.Show("文件错误：无效的头信息!", "Error");
            StateUpdate(STATE.FAULT_FILE_HEADER);
        }
        else if (((au8Bin[0x100] + au8Bin[0x102]) != 0xFF)
              || ((au8Bin[0x101] + au8Bin[0x103]) != 0xFF))
        {
            //MessageBox.Show("文件错误：无效的设备码!", "Error");
            StateUpdate(STATE.FAULT_FILE_DEVICE);
        }
        else if (device != u16Device)
        {
            //MessageBox.Show("文件错误：设备不支持!", "Error");
            StateUpdate(STATE.FAULT_FILE_DEVICE);
        }
        else if (((protocol0+protocol2) != 0xFF)
              || ((protocol1+protocol3) != 0xFF))
        {
            //MessageBox.Show("文件错误：无效的协议码!", "Error");
            StateUpdate(STATE.FAULT_FILE_PROTOCOL);
        }
        else if ((protocol&u16Protocol)==0)
        {
            //MessageBox.Show("文件错误：通信协议不支持!", "Error");
            StateUpdate(STATE.FAULT_FILE_PROTOCOL);
        }
        else
        {
            LogWrite("\nwrite file：");
            u16FileBlocks   = (ushort)(au8Bin.Length/u8MaxBlockByte);
            if (au8Bin.Length > (u16FileBlocks*u8MaxBlockByte))
            {
                u16FileBlocks++;
            }
            u32FileBytes    = (uint)au8Bin.Length;// au8S19.LongLength;
            u32FileCrc      = GetCRC32(au8Bin, (uint)au8Bin.Length);
            u16FileCrc      = GetCRC16Modbus(au8Bin, (uint)au8Bin.Length);//240);//
            IapReset();
            bIapStart       = true;                     //start update
        }
    }
    catch //(Exception ex)
    {
        //MessageBox.Show("Please select file 请打开文件！", "Error");
        StateUpdate(STATE.FAULT_FILE_OPEN);
    }
}

public void IapReset()
{
    bIapStart       = false;
    bIapEnd         = false;
    bTestStart      = false;
    bTestOk         = false;
    bTestFail       = false;
    u8IapFail       = 0;
    u8Step          = 0;
    u8StepLast      = 0;
    u16BlockRcv     = 0;
    u16BlockSend    = 0;
    u16BlockLast    = 0;
    u8Repeat        = 0;
    u8FailCode      = 0;
    u32OverTime     = MAX_UART_WAIT;
}

public void GenerateFileEncryption()
{
    if (0 == au8Source.Length)
    {
        return;
    }

    //LogWrite("\nGenerate 65K encryption file:");
    Stream stream = new FileStream(fileDest, FileMode.Create, FileAccess.ReadWrite);
    BinaryWriter writer = new BinaryWriter(stream);
    u16FileBlocks = (ushort)(au8Source.Length/u8MaxBlockByte);
    if (au8Source.Length > (u16FileBlocks*u8MaxBlockByte))
    {
        u16FileBlocks++;
    }
    for (ushort i = 2; i < (u16FileBlocks - 2); i++)//掐头2,去尾2,播种32
    {
        for (byte j = 0; j < 32; j++)
        {
            au8Source[i*u8MaxBlockByte+j] ^= au8SeedTbl[j];
        }
    }
    writer.Write(au8Source);
    stream.Close();
    writer.Close();
}

public void GenerateFileProduction()
{
    if ((0==au8SourceBoot.Length) || (0==au8Source.Length))
    {
        return;
    }

    //LogWrite("\nGenerate 65K production file:");
    Stream stream = new FileStream(fileDest, FileMode.Create, FileAccess.ReadWrite);
    BinaryWriter writer = new BinaryWriter(stream);
    writer.Write(au8SourceBoot);
    ushort length = (ushort)(0x2000 - au8SourceBoot.Length);
    byte[] append = new byte[length];
    for (ushort i = 0; i < length; i++)
    {
        append[i] = 0xFF;
    }
    ushort index = (ushort)(length - 1024);
    uint bytes = (uint)au8Source.Length;
    uint crc = GetCRC32(au8Source, bytes);
    append[index + 0] = 0;
    append[index + 1] = 0;
    append[index + 2] = 0;
    append[index + 3] = 0;

    append[index + 4] = (byte)(bytes >> 0);
    append[index + 5] = (byte)(bytes >> 8);
    append[index + 6] = (byte)(bytes >> 16);
    append[index + 7] = (byte)(bytes >> 24);

    append[index + 8] = (byte)(crc >> 0);
    append[index + 9] = (byte)(crc >> 8);
    append[index + 10] = (byte)(crc >> 16);
    append[index + 11] = (byte)(crc >> 24);

    writer.Write(append);
    writer.Write(au8Source);

    length = (ushort)(0x10000-0x2000 - au8Source.Length+16);
    byte[] append2 = new byte[length];
    for (ushort i = 0; i < length; i++)
    {
        append2[i] = 0xFF;
    }
    index = (ushort)(length - 16);
    append2[index + 0] = 0xFF;
    append2[index + 1] = 0x77;
    append2[index + 2] = 0xFF;
    append2[index + 3] = 0xFF;

    append2[index + 8] = 0x00;
    append2[index + 9] = 0xF0;
    append2[index +10] = 0x00;
    append2[index +11] = 0x01;
    writer.Write(append2);

    stream.Close();
    writer.Close();
}

public void GenerateFile65K()
{
    if ((0==au8Source.Length) || (au8Source.Length>=0xF000))
    {
        return;
    }

    //LogWrite("\nGenerate 65K file:");
    Stream stream = new FileStream(fileDest, FileMode.Create, FileAccess.ReadWrite);
    BinaryWriter writer = new BinaryWriter(stream);
    writer.Write(au8Source);

    ushort length = (ushort)(0x10000 - au8Source.Length + 16);
    byte[] append = new byte[length];
    for (ushort i = 0; i < length; i++)
    {
        append[i] = 0xFF;
    }
    ushort index = (ushort)(length - 16);
    append[index + 0] = 0xFF;
    append[index + 1] = 0x77;
    append[index + 2] = 0xFF;
    append[index + 3] = 0xFF;

    append[index + 8] = 0x00;
    append[index + 9] = 0xF0;
    append[index + 10] = 0x00;
    append[index + 11] = 0x01;
    writer.Write(append);

    stream.Close();
    writer.Close();
}

// 转16进制字符串,最高效的转换方法（避免格式化开销）
public static string BytesToHex(byte[] bytes, uint length)
{
    if (bytes == null) throw new ArgumentNullException(nameof(bytes));
    if (length < 0 || length > (uint)bytes.Length)
        throw new ArgumentOutOfRangeException(nameof(length));
    
    const string hexChars = "0123456789ABCDEF";
    //if (length>32)
    //{
    //    length = 32;
    //}
    char[] result = new char[length*4];

    int j=0;
    for (int i=0; i<length; i++)
    {
        if ((i!=0) && (i%32==0))
        {
            result[j++] = '\n';
        }
        byte b      = bytes[i];
        result[j++] = hexChars[b >> 4];   // 高4位
        result[j++] = hexChars[b & 0x0F]; // 低4位
        result[j++] = ' ';
    }
    result[j++] = '\n';

    char[] ret = new char[j];
    for (int i=0; i<j; i++)
    {
        ret[i] = result[i];
    }
    
    return new string(ret);
}
#endregion

#region event-handler-button
private void btnWrite_Click(object sender, EventArgs e)
{
    if (!serialPort1.IsOpen)
    {
        StateUpdate(STATE.FAULT_DEVICE_OPEN);
        return;
    }

    if (bIapStart)
    {
        IapReset();
        Thread.Sleep(20);
        return;
    }

    if (bAutoMode)
    {
        bAutoMode = false;
        btnAuto.Text = "Auto\n自动操作";
        //设置按钮的背景图片
        this.btnAuto.BackgroundImage       = Image.FromFile(@".\按钮背景图.jpg");   //替换为你的图片路径
        this.btnAuto.BackgroundImageLayout = ImageLayout.Center;                    //背景图片布局为居中
        Thread.Sleep(100);
    }
    FileWrite();
}

private void btnOpen_Click(object sender, EventArgs e)
{
    if (!serialPort1.IsOpen)
    {
        StateUpdate(STATE.FAULT_DEVICE_OPEN);
        return;
    }

    OpenFileDialog dialog	= new OpenFileDialog();
    dialog.InitialDirectory = AppDomain.CurrentDomain.BaseDirectory;//当前项目目录
    dialog.Filter           = "BIN文件|*.bin|HEX文件|*.hex|S19文件|*.s19|所有文件|*.*";
    dialog.RestoreDirectory = true;
    dialog.FilterIndex 		= 1;

    DialogResult result = dialog.ShowDialog();
    if (result == DialogResult.OK)
    {
        fileOpen 		= dialog.FileName;
        lblPath.Text 	= Path.GetDirectoryName(fileOpen);
        lblFile.Text 	= Path.GetFileName(fileOpen);
        au8Bin = File.ReadAllBytes(fileOpen);
        if ((au8Bin.Length<MIN_FILE_BYTE) || (au8Bin.Length>MAX_FILE_BYTE))
        {
            //MessageBox.Show("File Error 文件错误！", "Error");
            StateUpdate(STATE.FAULT_FILE_LENGTH);
        }
        else
        {
            LogWrite("\nopen  file：");
            LogWrite("\n"+lblPath.Text);
            LogWrite("\n"+lblFile.Text);
            u16FileBlocks = (ushort)(au8Bin.Length / u8MaxBlockByte);
            if (au8Bin.Length > (u16FileBlocks * u8MaxBlockByte))
            {
                u16FileBlocks++;
            }
            u32FileBytes = (uint)au8Bin.Length;// au8S19.LongLength;
            u32FileCrc = GetCRC32(au8Bin, (uint)au8Bin.Length);//240);//
            u16FileCrc = GetCRC16Modbus(au8Bin, (uint)au8Bin.Length);//240);//
            //u16FileCrcCcitt = GetCRC16Ccitt(au8Bin, (uint)au8Bin.Length);//240);//
            u16FileCrcXmodem = GetCRC16Xmodem(au8Bin, (uint)au8Bin.Length);//240);//
            LogWrite("\nbytes        = 0x"+u32FileBytes.ToString("X"));
            LogWrite("\nblocks       = 0x"+u16FileBlocks.ToString("X"));
            LogWrite("\nCRC32        = 0x"+u32FileCrc.ToString("X")+"\n");
            //LogWrite("\nCRC16Xmodem  = 0x"+u16FileCrcXmodem.ToString("X")+"\n");
            StateUpdate(STATE.STATE_FILE_OPEN_OK);
        }
    }
}

//先打开文件, 启动自动烧写的唯一条件：设备上线
//上电后，打开文件，不测试通路，直接切换自动操作， 会启动烧写，因为从来没有通讯过，认为设备首次上线
//上电后，打开文件，先测试通路，  再切换自动操作,不会启动烧写，因为先上线再切换自动操作，不会启动烧写，需先离线再上线
private void btnAuto_Click(object sender, EventArgs e)
{
    if (!serialPort1.IsOpen)
    {
        StateUpdate(STATE.FAULT_DEVICE_OPEN);
        return;
    }

    if (bIapStart)
    {
        IapReset();
        Thread.Sleep(20);
        return;
    }

    if (null == fileOpen)
    {
        //MessageBox.Show("Please select file! 请打开文件！", "Error");
        StateUpdate(STATE.FAULT_FILE_OPEN);
    }
    else if (bAutoMode)
    {
        bAutoMode = false;
        btnAuto.Text = "Auto\n自动操作";
        //设置按钮的背景图片
        this.btnAuto.BackgroundImage = null;// Image.FromFile(@".\按钮背景图.jpg");   //替换为你的图片路径
        this.btnAuto.BackgroundImageLayout = ImageLayout.None;// Center;                    //背景图片布局为居中
    }
    else
    {
        bAutoMode = true;
        btnAuto.Text = "Manual\n退出自动";
        //设置按钮的背景图片
        this.btnAuto.BackgroundImage = Image.FromFile(@".\按钮背景图.jpg");   //替换为你的图片路径
        this.btnAuto.BackgroundImageLayout = ImageLayout.Center;                    //背景图片布局为居中
    }
}

private void btnTest_Click(object sender, EventArgs e)
{
    /*if (!serialPort1.IsOpen)
    {
        StateUpdate(STATE.FAULT_DEVICE_OPEN);
        return;
    }*/

    if (bIapStart)
    {
        IapReset();
        Thread.Sleep(20);
        return;
    }

    if (bAutoMode)
    {
        bAutoMode = false;
        btnAuto.Text = "Auto\n自动操作";
        Thread.Sleep(100);
    }

    IapReset();
    bTestStart  = true;
    bTestOk     = false;
    bTestFail   = false;
    u32OverTime = MAX_UART_WAIT;
    
    //PlayMusic(mp3PathPower);
    SendTest();//SendData(0);//

    //电控程序自动生成:1,加密外发APP程序; 2,生产烧录二合一程序
    //生成之前,先统一全部清除,避免生成失败时，老文件仍存在
    File.Delete(Application.StartupPath + "\\EncryptionVcu.bin");
    File.Delete(Application.StartupPath + "\\EncryptionMcu.bin");
    File.Delete(Application.StartupPath + "\\EncryptionShare.bin");

    File.Delete(Application.StartupPath + "\\ProductionVcu.bin");
    File.Delete(Application.StartupPath + "\\ProductionVcuBoot.bin");
    File.Delete(Application.StartupPath + "\\ProductionMcu.bin");
    File.Delete(Application.StartupPath + "\\ProductionMcuBoot.bin");
    File.Delete(Application.StartupPath + "\\ProductionShare.bin");
    File.Delete(Application.StartupPath + "\\ProductionShareBoot.bin");

    try
    {
        fileDest    = Application.StartupPath + "\\EncryptionVcu.bin";
        au8Source   = File.ReadAllBytes(@".\Gpm32F011Vcu.bin");
        GenerateFileEncryption();

        fileDest    = Application.StartupPath + "\\ProductionVcu.bin";
        try
        {
            au8SourceBoot   = File.ReadAllBytes(@".\Gpm32F011VcuBoot.bin");
            au8Source       = File.ReadAllBytes(@".\Gpm32F011Vcu.bin");
            GenerateFileProduction();
        }
        catch//(Exception ex)
        {
            try
            {
                au8Source   = File.ReadAllBytes(@".\Gpm32F011Vcu.bin");
                GenerateFile65K();
            }
            catch { }
        }
    }
    catch { }

    try
    {
        au8Source       = File.ReadAllBytes(@".\Gpm32F011Mcu.bin");
        fileDest        = Application.StartupPath + "\\EncryptionMcu.bin";
        GenerateFileEncryption();

        fileDest        = Application.StartupPath + "\\ProductionMcu.bin";
        au8SourceBoot   = File.ReadAllBytes(@".\Gpm32F011McuBoot.bin");
        au8Source       = File.ReadAllBytes(@".\Gpm32F011Mcu.bin");
        GenerateFileProduction();
    }
    catch {}

    try
    {
        au8Source       = File.ReadAllBytes(@".\Gpm32F011Share.bin");
        fileDest        = Application.StartupPath + "\\EncryptionShare.bin";
        GenerateFileEncryption();

        fileDest        = Application.StartupPath + "\\ProductionShare.bin";
        au8SourceBoot   = File.ReadAllBytes(@".\Gpm32F011ShareBoot.bin");
        au8Source       = File.ReadAllBytes(@".\Gpm32F011Share.bin");
        GenerateFileProduction();
    }
    catch {}

    try
    { 
        fileDest    = Application.StartupPath + "\\ProductionVcuBoot.bin";
        au8Source   = File.ReadAllBytes(@".\Gpm32F011VcuBoot.bin");
        GenerateFile65K();
    }
    catch { }

    try
    {
        fileDest    = Application.StartupPath + "\\ProductionMcuBoot.bin";
        au8Source   = File.ReadAllBytes(@".\Gpm32F011McuBoot.bin");
        GenerateFile65K();
    }
    catch { }

    try
    {
        fileDest    = Application.StartupPath + "\\ProductionShareBoot.bin";
        au8Source   = File.ReadAllBytes(@".\Gpm32F011ShareBoot.bin");
        GenerateFile65K();
    }
    catch { }
}

private void progressBar1_Click(object sender, EventArgs e)
{
    if (0 == u8ClickProgress)
    {
        u32ClickWait = MAX_CLICK_WAIT;
    }
    u8ClickProgress++;
    if (u8ClickProgress >= 8)
    {
        u8ClickProgress = 0;
        u32ClickWait    = 0;
        if (bLogOpen)
        {
            bLogOpen    = false;
            logWriter.Close();
            logStream.Close();
            if (bLogMcu)
            {
                mcuWriter.Close();
                mcuStream.Close();
            }
        }
        else
        {
            bLogOpen                = true;
            bLogSimple              = false;
            string directoryPath    = "Log";
            string fileLog          = $"{DateTime.Now:yyyyMMdd}.log";
            string fileDate         = $"[{DateTime.Now:yyyyMMdd,HH:mm:ss}]:\n";
            string pathFile         = Path.Combine(Application.StartupPath, directoryPath, fileLog);
            //创建目录（如果不存在）
            Directory.CreateDirectory(directoryPath);
            //打开(若没有则创建)基于当前日期的文件名（格式：yyyyMMdd.log）
            logStream   = new FileStream(pathFile, FileMode.Append, FileAccess.Write,FileShare.Read);
            logWriter   = new StreamWriter(logStream, Encoding.UTF8);
            //bLogOpen    = true;
            //LogWrite("\n\n\n"+fileDate);       // 写入内容

            if (bLogMcu)
            {
                string allFile         = $"{DateTime.Now:yyyyMMdd}.all";
                string allPath         = Path.Combine(Application.StartupPath, directoryPath, allFile);
                //打开(若没有则创建)基于当前日期的文件名（格式：yyyyMMdd.all）
                allStream   = new FileStream(allPath, FileMode.Append, FileAccess.Write,FileShare.Read);
                allWriter   = new StreamWriter(allStream, Encoding.UTF8);

                string mcuFile         = $"{DateTime.Now:yyyyMMdd}.mcu";
                string mcuPath         = Path.Combine(Application.StartupPath, directoryPath, mcuFile);
                //打开(若没有则创建)基于当前日期的文件名（格式：yyyyMMdd.mcu）
                mcuStream   = new FileStream(mcuPath, FileMode.Append, FileAccess.Write,FileShare.Read);
                mcuWriter   = new StreamWriter(mcuStream, Encoding.UTF8);
                McuWrite("\n\n\n"+fileDate);
            }

            LogWrite("\n\n\n"+fileDate);       // 写入内容
        }
    }
}
private void lblState_Click(object sender, EventArgs e)
{
    if (bLogOpen)
    {
        bLogSimple    = true;
    }
}
#endregion

#region event_handler-ISR
//读请求:01 03 01 00 00 01 85 F6
//读响应:01 03 02 04 20 BB 5C
//写请求:01 10 01 10 00 01 02 11 22 38 49
//写响应:01 10 01 10 00 01 01 F0
private void serialPort1_DataReceived(object sender, EventArgs e)
{
    Array.Clear(au8RcvBuf, 0, au8RcvBuf.Length);
    if (serialPort1.BaudRate >= 38400)
    {
        Thread.Sleep(80);//Thread.Sleep(100);// (80);//50);//
    }
    else
    {
        Thread.Sleep(100);// (80);//50);//
    }
    
    try
    {
        int n = serialPort1.BytesToRead;
        serialPort1.Read(au8RcvBuf, 0, n);
        string strRcv = serialPort1.ReadExisting();
        LogWrite(BytesToHex(au8RcvBuf, (uint)n));

        if ((n>=5) && (n<=256))
        {
            if (((DEVICE_VCU_MKD   == u8Device)
              || (DEVICE_MCU_MKD   == u8Device)
              || (DEVICE_SHARE_MKD == u8Device))
             && (n >= 6))
            {
                if ((0xAA == au8RcvBuf[0]) && (0x55 == au8RcvBuf[1])
                    && (0x10 == au8RcvBuf[2]) && ((n - 6) == au8RcvBuf[4]))
                {
                    byte chksum = 0;
                    for (byte i = 0; i < (n - 3); i++)
                    {
                        chksum     += au8RcvBuf[2 + i];
                    }
                    if (chksum == au8RcvBuf[n - 1])
                    {                                           //和校验OK
                        bRcvFrame   = true;
                        u8Repeat    = 0;
                        u32OverTime = MAX_UART_WAIT;
                        if (bAutoMode)                          //自动连线
                        {
                            if (!bOnLine)
                            {
                                bAutoWrite = true;
                            }
                            bOnLine     = true;
                            u8LostTime  = MAX_TIME_LOST;
                        }
                        if (bTestStart)//liutodo:版本号
                        {
                            bTestOk     = true;
                            bTestFail   = false;
                            bTestStart  = false;
                            au8Version[0]   = 0;
                            au8Version[1]   = 0;
                            au8Version[2]   = (byte)au8RcvBuf[8];
                            for (byte i=0; i<16; i++)
                            {
                                au8VcuSn[i] = 0;
                                au8McuSn[i] = 0;
                            }
                        }

                        if ((0x1B==au8RcvBuf[3]) && (0x02==au8RcvBuf[4]))
                        {   //数据幁之响应，读取已收块号
                            ushort block = au8RcvBuf[5];
                            block       <<= 8;
                            block      += au8RcvBuf[6];
                            if (block>=0x8000)                  //故障码
                            {
                                u8FailCode = au8RcvBuf[6];
                            }
                            else
                            {
                                u16BlockSend = block;
                            }
                        }
                        else if ((0x1A==au8RcvBuf[3]) && (0x03==au8RcvBuf[4]))
                        {   //请求幁之响应，读取不能升级之原因
                            if (0 != au8RcvBuf[5])                
                            {//故障码
                                u8FailCode = au8RcvBuf[5];
                            }
                        }
                        else if ((0x1C==au8RcvBuf[3]) && (0x04==au8RcvBuf[4]))
                        {   //结束幁之响应，读取故障码,确定最终是否成功
                            if ((0!=au8RcvBuf[5]) || (0!=au8RcvBuf[6])
                             || (0!=au8RcvBuf[7]) || (0!=au8RcvBuf[8]))                  
                            {//故障码
                                u8FailCode = (byte)FAIL.OTA_ERR_FILE_CRC;
                            }
                        }
                    }
                }
            }
            else//modbus
            {
                byte command        = au8RcvBuf[1];
                ushort ccr1         = GetCRC16Modbus(au8RcvBuf, (uint)(n - 2));
                ushort ccr2         = au8RcvBuf[n - 1];
                ccr2              <<= 8;
                ccr2               += au8RcvBuf[n - 2];
                if (ccr1 == ccr2)
                {
                    //bRcvFrame     = true;
                    u8Repeat        = 0;
                    u32OverTime     = MAX_UART_WAIT;
                    if (bAutoMode)
                    {
                        if (!bOnLine)
                        {
                            bAutoWrite = true;
                        }
                        bOnLine     = true;
                        u8LostTime  = MAX_TIME_LOST;
                    }

                    if (bTestStart && (au8Match[0]==au8RcvBuf[0]) 
                     && (au8Match[1]==au8RcvBuf[1]) && (au8Match[2]==au8RcvBuf[2]))
                    {
                        bTestOk     = true;
                        bTestFail   = false;
                        bTestStart  = false;
                        au8Version[0]   = au8RcvBuf[3];
                        au8Version[1]   = au8RcvBuf[4];
                        au8Version[2]   = 0;
                        if (4 == au8Match[2])
                        {
                            au8Version[2]   = au8RcvBuf[5];
                        }

                        if ((DEVICE_VCU_TBT   == u8Device)
                         || (DEVICE_MCU_TBT   == u8Device)
                         || (DEVICE_SHARE_TBT == u8Device))
                        {
                            au8Version[0]   = au8RcvBuf[7];
                            au8Version[1]   = au8RcvBuf[8];
                            au8Version[2]   = au8RcvBuf[9];

                            for (byte i=0; i<16; i++)
                            {
                                au8VcuSn[i] = au8RcvBuf[i+29];
                                au8McuSn[i] = au8RcvBuf[i+13];
                            }
                        }
                        /*byte[] buffer = new byte[Marshal.SizeOf<INFOMATION>()]; // 假设buffer已填充数据
                        //INFOMATION result;

                        GCHandle handle = GCHandle.Alloc(buffer, GCHandleType.Pinned);
                        try
                        {
                            IntPtr ptr = handle.AddrOfPinnedObject();
                            infoTbt = Marshal.PtrToStructure<INFOMATION>(ptr);
                        }
                        finally
                        {
                            handle.Free();
                        }*/

                    }

                    u8FailCode = 0;
                    if (0x80 == (command&0x80))                         //故障幁
                    {
                        u8FailCode = au8RcvBuf[2];
                    }
                    else if (u8Device <= 2)//4)                             //电控
                    { 
                        if (!bRcvFrame && (0x03==au8RcvBuf[2]) && (0x0D==au8RcvBuf[3]))
                        {
                            u16BlockRcv++;
                            u16BlockSend = u16BlockRcv;
                        }
                    }
                    //04 45 16 13 03 0A 0B 0C 00 00 00 01 02 03 04 05 06 07 08 09 0D 0E 0F EA 3B
                    else if ((DEVICE_VCU_TBT   == u8Device)
                           ||(DEVICE_MCU_TBT   == u8Device)
                           ||(DEVICE_SHARE_TBT == u8Device))
                    {
                        if (0x16 == au8RcvBuf[2])
                        { 
                            ushort block = au8RcvBuf[8];
                            block     <<= 8;
                            block      += au8RcvBuf[9];
                            u16BlockRcv = block;//u16BlockSend;
                            u16BlockSend = u16BlockRcv;
                        }
                        else if (0x14 == au8RcvBuf[2])
                        { 
                            if (0x04 == au8RcvBuf[4])
                            {
                                u8FailCode = (byte)FAIL.OTA_ERR_FILE_CRC;
                            }
                            else if ((0x03 == au8RcvBuf[4])||(0x08 == au8RcvBuf[4]))
                            {
                                u8FailCode = (byte)FAIL.OTA_ERR_EXCUTE;//固件执行失败
                            }
                            else if (0x05 == au8RcvBuf[4])
                            {
                                u8FailCode = (byte)FAIL.OTA_ERR_ERASE;//固件擦写失败
                            }
                            else if (0x07 == au8RcvBuf[4])
                            {
                                u8FailCode = (byte)FAIL.OTA_ERR;//固件升级失败
                            }
                        }
                    }
                    bRcvFrame     = true;
                }
                else
                {
                    crcErrCnt++;
                    //bRcvFrame = true;
                    //u32OverTime = MAX_UART_WAIT;
                }
            }
        }
        serialPort1.DiscardInBuffer();
    }
    catch //(Exception ex)//正在发送时关闭窗口,串口关闭扔接收到数据,会抛出异常
    {
    }
}

private void serialPort2_DataReceived(object sender, EventArgs e)
{
    Array.Clear(au8ListenBuf, 0, au8ListenBuf.Length);
    Thread.Sleep(50);
    try
    {
        int n = serialPort2.BytesToRead;
        serialPort2.Read(au8ListenBuf, 0, n);
        string strRcv = serialPort2.ReadExisting();
        u32McuCnt++;
        if  (bLogOpen && (n>6)         && (au8ListenBuf[0]==0x01) 
            && (au8ListenBuf[1]==0x10) && (au8ListenBuf[2]==0x03)
            && (au8ListenBuf[3]>=0x05) && (au8ListenBuf[3]<=0x0D))
        {                                               //过滤掉工作幁
            int i       = 4;
            bool match  = false;
            for (i=4; i<(n-6); i++)                     //找出响应幁
            {
                if  ((au8ListenBuf[i+0]==0x01) 
                  && (au8ListenBuf[i+1]==0x10)
                  && (au8ListenBuf[i+2]==0x03)
                  && (au8ListenBuf[i+3]>=0x05)
                  && (au8ListenBuf[i+3]<=0x0D))
                {
                    match = true;
                    break;
                }
            }
            if (match)
            {
                byte[] response = new byte[256];
                Array.Copy(au8ListenBuf, i, response, 0, (n-i));//复制数组
                if (bLogSimple && (i>32))
                {
                    McuWrite(BytesToHex(au8ListenBuf, 32));
                }
                else
                {
                    McuWrite(BytesToHex(au8ListenBuf, (uint)i));
                }
                McuWrite(BytesToHex(response, (uint)(n-i)));
            }
            else
            {
                McuWrite(BytesToHex(au8ListenBuf, (uint)n));
            }

            if (!bLogSimple || (au8ListenBuf[2]!=0x03) || (au8ListenBuf[3]!=0x0D))
            {
                McuWrite("\n");
            }
        }
        serialPort2.DiscardInBuffer();
    }
    catch {}
}

//单位:100ms
private void timer1_Tick(object sender, EventArgs e)
{
    u8AutoTime++;

    if (u8LostTime > 0)
    {
        u8LostTime--;
        if (0 == u8LostTime)
        {
            bOnLine     = false;
            bAutoWrite  = false;
        }
    }

    if (u32OverTime > 0)
    {
        u32OverTime--;
    }

    if (u32ClickWait > 0)
    {
        u32ClickWait--;
        if (0 == u32ClickWait)
        {
            u8ClickProgress = 0;
        }
    }
}
#endregion
}//public partial class MainForm : Form
}//namespace SineIAP