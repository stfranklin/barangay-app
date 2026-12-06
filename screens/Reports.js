import { View, Text, Pressable } from 'react-native';
import { Page } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useEffect, useState, useCallback } from 'react';

export default function Reports() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadStats = useCallback(async () => {
    setLoading(true);
    const { count: residentCount } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'resident');
    const { count: activeCount } = await supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'resident').eq('active', true);
    const { count: courtCount } = await supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('kind', 'court');
    const { count: clinicCount } = await supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('kind', 'clinic');
    const { count: requestCount } = await supabase.from('requests').select('id', { count: 'exact', head: true });

    // Monthly trend for current year
    const startOfYear = new Date(new Date().getFullYear(), 0, 1).toISOString();
    const { data: trendData } = await supabase.from('bookings').select('date').gte('date', startOfYear);
    const trend = (trendData || []).reduce((acc, b) => {
      const month = new Date(b.date).getMonth();
      acc[month] = (acc[month] || 0) + 1;
      return acc;
    }, {});

    setStats({ residents: residentCount, active: activeCount, court: courtCount, clinic: clinicCount, requests: requestCount, trend });
    setLoading(false);
  }, []);

  useEffect(() => { loadStats(); }, [loadStats]);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const maxTrend = Math.max(...Object.values(stats?.trend || {0: 0}), 1);

  return (
    <Page title='Analytics'>
      <Pressable onPress={loadStats} accessibilityRole='button' className='mb-4'>
        <Text className='text-crimson font-semibold'>Refresh report</Text>
      </Pressable>
      {loading ? <Text className='text-muted'>Loading report data...</Text> : (
        <View>
          <View className='flex-row flex-wrap'>
            <View className='w-1/2 p-1'>
              <View className='rounded-2xl border border-line bg-card p-4'>
                <Text className='text-xs font-bold text-muted uppercase'>Residents</Text>
                <Text className='text-2xl font-bold text-ink'>{stats.residents}</Text>
                <Text className='text-xs text-green-500'>{stats.active} active</Text>
              </View>
            </View>
            <View className='w-1/2 p-1'>
              <View className='rounded-2xl border border-line bg-card p-4'>
                <Text className='text-xs font-bold text-muted uppercase'>Clinic</Text>
                <Text className='text-2xl font-bold text-ink'>{stats.clinic}</Text>
                <Text className='text-xs text-muted'>Total appts</Text>
              </View>
            </View>
            <View className='w-1/2 p-1'>
              <View className='rounded-2xl border border-line bg-card p-4'>
                <Text className='text-xs font-bold text-muted uppercase'>Court</Text>
                <Text className='text-2xl font-bold text-ink'>{stats.court}</Text>
                <Text className='text-xs text-muted'>Total bookings</Text>
              </View>
            </View>
            <View className='w-1/2 p-1'>
              <View className='rounded-2xl border border-line bg-card p-4'>
                <Text className='text-xs font-bold text-muted uppercase'>Documents</Text>
                <Text className='text-2xl font-bold text-ink'>{stats.requests}</Text>
                <Text className='text-xs text-muted'>Requests made</Text>
              </View>
            </View>
          </View>

          <View className='mt-4 p-1'>
            <View className='rounded-2xl border border-line bg-card p-5'>
              <Text className='text-xs font-bold text-muted uppercase mb-4'>Booking Trend (2026)</Text>
              <View className='flex-row items-end h-32'>
                {monthNames.map((m, i) => {
                  const count = stats.trend[i] || 0;
                  const height = (count / maxTrend) * 100;
                  return (
                    <View key={m} className='flex-1 items-center'>
                      <View className='w-full px-1 items-center'>
                        <View style={{ height: `${height}%` }} className='w-full bg-crimson opacity-80 rounded-t-sm' />
                      </View>
                      <Text className='text-[8px] mt-1 text-muted'>{m}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          </View>
        </View>
      )}
    </Page>
  );
}
